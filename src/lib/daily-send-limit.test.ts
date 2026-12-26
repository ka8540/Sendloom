import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "@prisma/client";

const { sendLedgerMock, gmailSubmissionMock, recipientJobMock, redisEvalMock, redisZremMock } = vi.hoisted(() => ({
  sendLedgerMock: { findMany: vi.fn() },
  gmailSubmissionMock: { findMany: vi.fn() },
  recipientJobMock: { findMany: vi.fn() },
  redisEvalMock: vi.fn(),
  redisZremMock: vi.fn()
}));

vi.mock("@/lib/env", () => ({ env: { GMAIL_DAILY_SEND_SAFETY_LIMIT: 3 } }));
vi.mock("@/lib/db", () => ({ prisma: {
  sendLedger: sendLedgerMock,
  gmailSubmission: gmailSubmissionMock,
  recipientJob: recipientJobMock
} }));
vi.mock("@/lib/redis", () => ({ getRedis: () => ({ eval: redisEvalMock, zrem: redisZremMock }) }));

import {
  aggregateSenderWindows,
  getConfirmedSendsLast24h,
  commitSendReservation,
  getGmailDailySendWindow,
  listCampaignIdsWithConfirmedSendsSince,
  reserveSendCapacity,
  ROLLING_WINDOW_MS
} from "@/lib/daily-send-limit";

const SCOPE = { userId: "user_1", senderProfileId: "sender_1" };
const recent = () => new Date(Date.now() - 60_000);
const expired = () => new Date(Date.now() - ROLLING_WINDOW_MS - 60_000);

function entry(id: string, sentAt = recent(), recipientJobId: string | null = null) {
  return { id, sentAt, messageId: `message_${id}`, recipientJobId, campaignId: "campaign_1" };
}
function submission(id: string, submittedAt = recent(), chargeable = true, sendLedgerId: string | null = null) {
  return { attemptId: id, submittedAt, chargeable, sendLedgerId };
}
function mockWindow({
  ledger = [], submissions = [], legacyLedgerRecipients = [], legacyRecipients = []
}: {
  ledger?: ReturnType<typeof entry>[];
  submissions?: ReturnType<typeof submission>[];
  legacyLedgerRecipients?: { id: string; metadata: Record<string, string> }[];
  legacyRecipients?: { id: string; metadata: Record<string, string>; campaignRun: { campaignId: string } }[];
} = {}) {
  sendLedgerMock.findMany.mockResolvedValueOnce(ledger);
  if (ledger.some((item) => item.id.startsWith("legacy_") && item.recipientJobId)) {
    recipientJobMock.findMany.mockResolvedValueOnce(legacyLedgerRecipients);
  }
  recipientJobMock.findMany.mockResolvedValueOnce(legacyRecipients);
  gmailSubmissionMock.findMany.mockResolvedValueOnce(submissions);
}
function missingTable(table: string) {
  return new Prisma.PrismaClientKnownRequestError(`The table public.${table} does not exist`, {
    code: "P2021", clientVersion: "test", meta: { table: `public.${table}` }
  });
}

beforeEach(() => { vi.resetAllMocks(); });

describe("rolling Gmail submission budget", () => {
  it("aggregates independent sender budgets without imposing a user-wide 450 cap", async () => {
    mockWindow({ submissions: [submission("a"), submission("b"), submission("c")] });
    mockWindow({ submissions: [submission("d")] });
    const first = await getGmailDailySendWindow({ userId: "user_1", senderProfileId: "sender_1" });
    const second = await getGmailDailySendWindow({ userId: "user_1", senderProfileId: "sender_2" });
    const total = aggregateSenderWindows([first, second]);
    expect(first.isBlocked).toBe(true);
    expect(second.isBlocked).toBe(false);
    expect(total).toMatchObject({ limit: 6, quotaUsedLast24h: 4, remaining: 2, isBlocked: false });
  });

  it("has the configured cap and excludes unsent, suppressed, and pre-submission invalid jobs", async () => {
    mockWindow();
    const window = await getGmailDailySendWindow(SCOPE);
    expect(window).toMatchObject({ limit: 3, quotaUsedLast24h: 0, remaining: 3, isBlocked: false });
  });

  it.each(["ACCEPTED", "REJECTED", "UNCERTAIN"])("charges a %s Gmail attempt regardless of recipient outcome", async () => {
    mockWindow({ submissions: [submission("attempt_1")] });
    const window = await getGmailDailySendWindow(SCOPE);
    expect(window.quotaUsedLast24h).toBe(1);
    expect(recipientJobMock.findMany.mock.calls[0]?.[0].where.status).toBeUndefined();
  });

  it("charges an accepted message after bounce or Invalid reclassification", async () => {
    mockWindow({ ledger: [entry("accepted", recent(), "job_invalid")] });
    const window = await getGmailDailySendWindow(SCOPE);
    expect(window.quotaUsedLast24h).toBe(1);
    expect(window.remaining).toBe(2);
    expect(recipientJobMock.findMany.mock.calls[0]?.[0].where.status).toBeUndefined();
  });

  it("does not double count the same accepted attempt in both ledgers", async () => {
    mockWindow({ ledger: [entry("accepted")], submissions: [submission("attempt_1", recent(), true, "accepted")] });
    expect((await getGmailDailySendWindow(SCOPE)).quotaUsedLast24h).toBe(1);
  });

  it("counts distinct retry attempts separately while excluding confirmed auth/rate-limit rejects", async () => {
    mockWindow({ submissions: [submission("retry_1"), submission("retry_2"), submission("auth", recent(), false)] });
    const window = await getGmailDailySendWindow(SCOPE);
    expect(window.quotaUsedLast24h).toBe(2);
    expect(window.remaining).toBe(1);
  });

  it("blocks at the cap and resets when the oldest chargeable attempt expires", async () => {
    const oldest = new Date(Date.now() - ROLLING_WINDOW_MS + 60_000);
    mockWindow({ submissions: [submission("a", oldest), submission("b"), submission("c")] });
    const window = await getGmailDailySendWindow(SCOPE);
    expect(window.isBlocked).toBe(true);
    expect(window.remaining).toBe(0);
    expect(window.resetAt).toBe(new Date(oldest.getTime() + ROLLING_WINDOW_MS).toISOString());
    expect(window.oldestCountedSubmissionAt).toBe(oldest.toISOString());
  });

  it("queries only the sender and rolling window", async () => {
    mockWindow();
    await getGmailDailySendWindow(SCOPE);
    const where = gmailSubmissionMock.findMany.mock.calls[0][0].where;
    expect(where.senderProfileId).toBe("sender_1");
    expect(where.userId).toBeUndefined();
    expect(where.OR[0].submittedAt.gte.getTime()).toBeGreaterThan(Date.now() - ROLLING_WINDOW_MS - 1000);
  });

  it("does not re-age a successful response whose original attempt just expired", async () => {
    mockWindow({ ledger: [entry("accepted", recent())], submissions: [submission("attempt_1", expired(), true, "accepted")] });
    expect((await getGmailDailySendWindow(SCOPE)).quotaUsedLast24h).toBe(0);
  });

  it("uses user scope only when no sender profile is provided", async () => {
    mockWindow();
    await getGmailDailySendWindow({ userId: "user_2" });
    expect(gmailSubmissionMock.findMany.mock.calls[0][0].where.userId).toBe("user_2");
  });

  it("does not re-age an old legacy ledger row from mutable updatedAt", async () => {
    mockWindow({
      ledger: [entry("legacy_job", recent(), "job")],
      legacyLedgerRecipients: [{ id: "job", metadata: { resolvedAt: expired().toISOString() } }]
    });
    expect((await getGmailDailySendWindow(SCOPE)).quotaUsedLast24h).toBe(0);
  });

  it("counts a legacy accepted row with original timestamp even after status changes", async () => {
    const sentAt = recent();
    mockWindow({
      ledger: [entry("legacy_job", recent(), "job")],
      legacyLedgerRecipients: [{ id: "job", metadata: { sentAt: sentAt.toISOString() } }]
    });
    expect((await getGmailDailySendWindow(SCOPE)).quotaUsedLast24h).toBe(1);
  });

  it("keeps successful-send analytics distinct from rejected quota attempts", async () => {
    sendLedgerMock.findMany.mockResolvedValueOnce([entry("accepted")]);
    recipientJobMock.findMany.mockResolvedValueOnce([]);
    expect((await getConfirmedSendsLast24h(SCOPE)).count).toBe(1);
    expect(gmailSubmissionMock.findMany).not.toHaveBeenCalled();
  });

  it("retains campaign attribution after recipient reclassification", async () => {
    sendLedgerMock.findMany.mockResolvedValueOnce([entry("accepted", recent(), "invalid_now")]);
    recipientJobMock.findMany.mockResolvedValueOnce([]);
    const ids = await listCampaignIdsWithConfirmedSendsSince(SCOPE, new Date(Date.now() - ROLLING_WINDOW_MS));
    expect([...ids]).toEqual(["campaign_1"]);
  });

  it("fails closed when the new quota table has not been deployed", async () => {
    sendLedgerMock.findMany.mockResolvedValueOnce([]);
    recipientJobMock.findMany.mockResolvedValueOnce([]);
    gmailSubmissionMock.findMany.mockRejectedValueOnce(missingTable("GmailSubmission"));
    expect(await getGmailDailySendWindow(SCOPE)).toMatchObject({ ledgerAvailable: false, remaining: 0 });
  });

  it("fails closed when the original ledger is unavailable", async () => {
    sendLedgerMock.findMany.mockRejectedValueOnce(missingTable("SendLedger"));
    expect(await getGmailDailySendWindow(SCOPE)).toMatchObject({ ledgerAvailable: false, remaining: 0 });
    expect(gmailSubmissionMock.findMany).not.toHaveBeenCalled();
  });
});

describe("concurrent reservations", () => {
  it("denies at the DB cap before touching Redis", async () => {
    mockWindow({ submissions: [submission("a"), submission("b"), submission("c")] });
    expect((await reserveSendCapacity(SCOPE)).allowed).toBe(false);
    expect(redisEvalMock).not.toHaveBeenCalled();
  });

  it("reserves atomically when Redis admits the next slot", async () => {
    mockWindow({ submissions: [submission("a")] });
    redisEvalMock.mockResolvedValueOnce([1, 2]);
    const result = await reserveSendCapacity(SCOPE);
    expect(result.allowed).toBe(true);
    if (result.allowed) expect(result.remaining).toBe(1);
    expect(redisEvalMock.mock.calls[0][2]).toContain("sender:sender_1");
  });

  it("denies when another worker has reserved the remaining slot", async () => {
    mockWindow({ submissions: [submission("a"), submission("b")] });
    redisEvalMock.mockResolvedValueOnce([0, 3]);
    mockWindow({ submissions: [submission("a"), submission("b")] });
    expect((await reserveSendCapacity(SCOPE)).allowed).toBe(false);
  });

  it("admits only one of two workers racing for the final slot", async () => {
    const existing = [submission("a"), submission("b")];
    mockWindow({ submissions: existing });
    mockWindow({ submissions: existing });
    mockWindow({ submissions: existing }); // denied worker refreshes the display window
    let reserved = 0;
    redisEvalMock.mockImplementation(async (_script, _keys, _key, _cutoff, _member, _now, cap, dbCount) => {
      const total = Number(dbCount) + reserved;
      if (total >= Number(cap)) return [0, total];
      reserved++;
      return [1, total + 1];
    });
    const results = await Promise.all([reserveSendCapacity(SCOPE), reserveSendCapacity(SCOPE)]);
    expect(results.filter((result) => result.allowed)).toHaveLength(1);
  });

  it("passes the DB-visible attempt IDs to the atomic marker cleanup", async () => {
    mockWindow({ submissions: [submission("already-visible")] });
    redisEvalMock.mockResolvedValueOnce([1, 2]);
    await reserveSendCapacity(SCOPE);
    expect(redisEvalMock.mock.calls[0][0]).toContain("'c:' .. ARGV[i]");
    expect(redisEvalMock.mock.calls[0].at(-1)).toBe("already-visible");
  });

  it("atomically commits the reservation marker for a durable attempt", async () => {
    redisEvalMock.mockResolvedValueOnce(1);
    await commitSendReservation(SCOPE, "r:1", "attempt_1", recent());
    expect(redisEvalMock.mock.calls[0][0]).toContain("ZSCORE");
    expect(redisEvalMock.mock.calls[0][0]).toContain("redis.call('ZREM'");
    expect(redisEvalMock.mock.calls[0]).toContain("attempt_1");
  });

  it("refuses a Gmail POST after Redis lost the reservation", async () => {
    redisEvalMock.mockResolvedValueOnce(0);
    await expect(commitSendReservation(SCOPE, "lost", "attempt_1", recent())).rejects.toThrow("reservation expired");
  });

  it("fails closed when Redis cannot reserve capacity", async () => {
    mockWindow();
    redisEvalMock.mockRejectedValueOnce(new Error("redis unavailable"));
    const result = await reserveSendCapacity(SCOPE);
    expect(result.allowed).toBe(false);
    if (!result.allowed) expect(result.window.ledgerAvailable).toBe(false);
  });
});

it("a follow-up ledger row does not mask the legacy original send", async () => {
  const followUp = { ...entry("reply", recent(), "job"), kind: "FOLLOW_UP" };
  mockWindow({
    ledger: [followUp],
    submissions: [submission("attempt", recent(), true, followUp.id)],
    legacyRecipients: [{ id: "job", metadata: { resolvedAt: recent().toISOString() }, campaignRun: { campaignId: "campaign_1" } }]
  });
  expect((await getGmailDailySendWindow(SCOPE)).sentLast24h).toBe(2);
  expect(recipientJobMock.findMany.mock.calls.at(-1)?.[0].where.id).toBeUndefined();
});
