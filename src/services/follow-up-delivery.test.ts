import { beforeEach, describe, expect, it, vi } from "vitest";
import { processDueFollowUps } from "./follow-up-delivery";

const m = vi.hoisted(() => ({
  finalCheck: vi.fn(), list: vi.fn(), update: vi.fn(), audience: vi.fn(), ledger: vi.fn(), reserve: vi.fn(), release: vi.fn(),
  pace: vi.fn(), send: vi.fn(), start: vi.fn(), settle: vi.fn(), post: vi.fn(), initial: vi.fn()
}));
vi.mock("@/lib/db", () => ({ prisma: {
  recipientJob: { findFirst: m.finalCheck },
  followUpDelivery: { findMany: m.list, updateMany: m.update }, sendLedger: { findFirst: m.initial }
} }));
vi.mock("@/lib/env", () => ({ env: {} }));
vi.mock("@/services/follow-ups", () => ({
  finished: ["COMPLETED", "FAILED"], followUpAudience: m.audience, FollowUpError: class extends Error {}
}));
vi.mock("@/lib/daily-send-limit", () => ({ reserveSendCapacity: m.reserve, releaseSendReservation: m.release }));
vi.mock("@/lib/rate-limit", () => ({ consumeSendWindow: m.pace, getSendWindowKey: () => "sender" }));
vi.mock("@/lib/provider", () => ({ sendEmail: m.send, generateRfcMessageId: () => "attempt" }));
vi.mock("@/services/gmail-submissions", () => ({
  startGmailSubmission: m.start, settleGmailSubmission: m.settle, gmailSubmissionFailureOutcome: () => "UNCERTAIN"
}));
vi.mock("@/services/send-ledger", () => ({ recordSendOnLedger: m.ledger }));

const item = {
  recipientJobId: "job", email: "one@example.org", runId: "run", dueAt: new Date(0), originalMessageId: "first",
  followUp: { userId: "owner", senderProfileId: "sender", body: "<script>hi</script>", run: { campaignId: "sequence" } }
};
const target = {
  sender: { id: "sender", fromEmail: "sender@example.org", oauthRefreshToken: "refresh" },
  audience: [{ email: item.email, originalMessageId: "first", subject: "Hello" }]
};

describe("follow-up delivery worker", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    m.finalCheck.mockResolvedValue({ id: "job" });
    m.list.mockResolvedValue([item]);
    m.update.mockResolvedValue({ count: 1 });
    m.initial.mockResolvedValue({ sentAt: new Date(Date.now() - 3 * 86400000), senderProfileId: "sender", userId: "owner", threadId: "thread" });
    m.audience.mockResolvedValue(target);
    m.reserve.mockResolvedValue({ allowed: true, reservationId: "slot" });
    m.pace.mockResolvedValue({ allowed: true });
    m.send.mockImplementation(async args => {
      await args.onSubmissionStart();
      m.post();
      return { data: { id: "second", threadId: "thread" } };
    });
  });

  it.each([0.5, 11])("does not submit on elapsed day %i even if queued", async days => {
    m.initial.mockResolvedValue({ senderProfileId: "sender", userId: "owner", sentAt: new Date(Date.now() - days * 86400000) });
    await processDueFollowUps();
    expect(m.reserve).not.toHaveBeenCalled();
    expect(m.post).not.toHaveBeenCalled();
    expect(m.update.mock.calls.at(-1)?.[0].data).toMatchObject(days < 1 ? { reason: "WAITING" } : { status: "SKIPPED" });
  });

  it.each([23, 24])("checks the original timestamp for a one-day delay at %i hours", async hours => {
    m.list.mockResolvedValue([{ ...item, original: { followUpHtml: "<p>Hello</p>" },
      followUp: { ...item.followUp, delayMinutes: 1440 } }]);
    const sentAt = new Date(Date.now() - hours * 3600000);
    m.initial.mockResolvedValue({ senderProfileId: "sender", userId: "owner", sentAt });
    await processDueFollowUps();
    expect(m.post).toHaveBeenCalledTimes(hours === 24 ? 1 : 0);
    if (hours === 23) {
      expect(m.update.mock.calls.at(-1)?.[0].data).toEqual({
        dueAt: new Date(sentAt.getTime() + 86400000), reason: "WAITING"
      });
    }
  });

  it("defers an early wake, then allows a morning reply before 24 hours on the next local date", async () => {
    vi.useFakeTimers();
    try {
      m.initial.mockResolvedValue({ senderProfileId: "sender", userId: "owner", sentAt: new Date("2026-12-27T05:00:00Z") });
      m.list.mockResolvedValue([{ ...item, original: { followUpHtml: "<p>Hi</p>" },
        followUp: { ...item.followUp, delayMinutes: 1440, sendTime: "09:30:05", timeZone: "America/Phoenix" } }]);
      const dueAt = new Date("2026-12-27T16:30:05Z");
      vi.setSystemTime(dueAt.getTime() - 1000);
      await processDueFollowUps();
      expect(m.reserve).not.toHaveBeenCalled();
      expect(m.update.mock.calls.at(-1)?.[0].data).toMatchObject({ dueAt, reason: "WAITING" });
      vi.setSystemTime(dueAt);
      await processDueFollowUps();
      expect(m.post).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("allows the final day after a delayed wake", async () => {
    m.initial.mockResolvedValue({ senderProfileId: "sender", userId: "owner", sentAt: new Date(Date.now() - 10 * 86400000 - 5000) });
    await processDueFollowUps();
    expect(m.post).toHaveBeenCalledTimes(1);
  });

  it("uses the personalized reply in the original thread and never submits a missing body", async () => {
    const automatic = { ...item, followUp: { ...item.followUp, delayMinutes: 2880 } };
    m.list.mockResolvedValue([{ ...automatic, original: { followUpHtml: "<p>Hi Alex</p>" } }]);
    await processDueFollowUps();
    expect(m.send.mock.calls[0][0]).toMatchObject({
      outreach: { userId: "owner", campaignId: "sequence" },
      html: "<p>Hi Alex</p>", subject: "Hello", reply: { messageId: "first", threadId: "thread" }
    });
    m.list.mockResolvedValue([{ ...automatic, original: { followUpHtml: null } }]);
    await processDueFollowUps();
    expect(m.post).toHaveBeenCalledTimes(1);
  });

  it("checks due time and both statuses, claims the job and records one separate follow-up", async () => {
    await processDueFollowUps();
    expect(m.list.mock.calls[0][0].where).toMatchObject({
      status: "PENDING", dueAt: { lte: expect.any(Date) },
      followUp: { scheduledFor: { lte: expect.any(Date) }, OR: [
        { delayMinutes: null, run: {
          status: { in: ["COMPLETED", "FAILED"] }, campaign: { status: { in: ["COMPLETED", "FAILED"] } }
        } },
        { delayMinutes: { not: null }, run: {
          status: { in: ["COMPLETED", "FAILED", "RUNNING"] },
          campaign: { status: { in: ["COMPLETED", "FAILED", "RUNNING", "SCHEDULED"] } }
        } }
      ] }
    });
    expect(m.audience).toHaveBeenCalledTimes(2);
    expect(m.send.mock.calls[0][0]).toMatchObject({
      subject: "Hello", reply: { messageId: "first", threadId: "thread" }, to: item.email
    });
    expect(m.send.mock.calls[0][0].html).not.toContain("<script>");
    expect(m.start.mock.invocationCallOrder[0]).toBeLessThan(m.post.mock.invocationCallOrder[0]);
    expect(m.settle).toHaveBeenCalledWith("attempt", "ACCEPTED");
    expect(m.ledger).toHaveBeenCalledWith(expect.objectContaining({
      recipientJobId: "job", messageId: "second", threadId: "thread", kind: "FOLLOW_UP", attemptId: "attempt"
    }));
  });

  it("never sends after another worker claimed the same pending row", async () => {
    m.update.mockResolvedValueOnce({ count: 0 }).mockResolvedValueOnce({ count: 0 });
    await processDueFollowUps();
    expect(m.reserve).not.toHaveBeenCalled();
    expect(m.send).not.toHaveBeenCalled();
  });

  it("blocks a reply or suppression received while reading Gmail", async () => {
    m.audience.mockResolvedValueOnce(target).mockResolvedValueOnce({ ...target, audience: [] });
    await processDueFollowUps();
    expect(m.post).not.toHaveBeenCalled();
    expect(m.start).not.toHaveBeenCalled();
    expect(m.release).toHaveBeenCalledOnce();
    expect(m.update.mock.calls.at(-1)?.[0].data.status).toBe("SKIPPED");
  });

  it("respects cancellation between reading Gmail and claiming submission", async () => {
    m.update.mockImplementation(async ({ data }) => ({ count: data.status === "SUBMITTING" ? 0 : 1 }));
    await processDueFollowUps();
    expect(m.post).not.toHaveBeenCalled();
    expect(m.start).not.toHaveBeenCalled();
    expect(m.release).toHaveBeenCalledOnce();
  });

  it("excludes a reserved submission if a pause or reply arrives during the quota handoff", async () => {
    m.finalCheck.mockResolvedValue(null);
    await processDueFollowUps();
    expect(m.post).not.toHaveBeenCalled();
    expect(m.settle).toHaveBeenCalledWith("attempt", "EXCLUDED");
    expect(m.ledger).not.toHaveBeenCalled();
  });

  it("rejects a changed original sender", async () => {
    m.initial.mockResolvedValue({ senderProfileId: "another", userId: "owner" });
    await processDueFollowUps();
    expect(m.send).not.toHaveBeenCalled();
    expect(m.reserve).not.toHaveBeenCalled();
  });

  it("defers a full sender window without consuming a daily slot", async () => {
    const retryAt = new Date(Date.now() + 50000);
    m.pace.mockResolvedValue({ allowed: false, retryAt });
    await processDueFollowUps();
    expect(m.release).toHaveBeenCalledOnce();
    expect(m.update.mock.calls.at(-1)?.[0].data.dueAt).toEqual(retryAt);
    expect(m.send).not.toHaveBeenCalled();
  });

  it("does not send with exhausted daily capacity", async () => {
    m.reserve.mockResolvedValue({ allowed: false, window: { resetAt: null } });
    await processDueFollowUps();
    expect(m.send).not.toHaveBeenCalled();
    expect(m.update.mock.calls.at(-1)?.[0].data.reason).toBe("DAILY_LIMIT");
  });

  it("never automatically resends after a timeout or interrupted submission", async () => {
    m.post.mockImplementation(() => { throw new Error("timeout"); });
    await processDueFollowUps();
    expect(m.update.mock.calls[0][0]).toMatchObject({ where: { status: "SUBMITTING" }, data: { status: "UNCONFIRMED" } });
    expect(m.settle).toHaveBeenCalledWith("attempt", "UNCERTAIN");
    expect(m.update.mock.calls.at(-1)?.[0].data.status).toBe("UNCONFIRMED");
    expect(m.ledger).not.toHaveBeenCalled();
  });
});
