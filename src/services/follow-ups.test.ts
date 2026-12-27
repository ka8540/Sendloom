import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma, type RecipientJobStatus } from "@prisma/client";

const mocks = vi.hoisted(() => ({
  campaign: vi.fn(), jobs: vi.fn(), suppressions: vi.fn(), create: vi.fn(), cancel: vi.fn()
}));
vi.mock("@/lib/db", () => ({ prisma: {
  campaign: { findFirst: mocks.campaign }, recipientJob: { findMany: mocks.jobs },
  suppression: { findMany: mocks.suppressions }, sequenceFollowUp: { create: mocks.create },
  followUpDelivery: { updateMany: mocks.cancel }
} }));
vi.mock("@/lib/env", () => ({ env: { FOLLOW_UP_MIN_DELAY_MINUTES: 0 } }));
vi.mock("@/services/bounces", () => ({ senderHasBounceReadScope: () => true }));
import { cancelFollowUp, canFollowUp, followUpAudience, followUpInput, followUpTime, scheduleFollowUp } from "./follow-ups";

const key = { userId: "owner", campaignId: "seq", runId: "r" };
const input = { runId: key.runId, body: "Following up", delayDays: 3 };
const sent = {
  id: "job", recipientEmail: "Amy@example.org", providerMessageId: "gmail", status: "SENT" as RecipientJobStatus,
  metadata: null, lastError: null, repliedAt: null, replyCount: 0, subject: "Original"
};
const now = new Date("2030-04-01T12:00:00Z");
const campaign = {
  user: { adultVerifiedAt: now, termsAcceptedAt: now, privacyAcceptedAt: now, antiAbuseAcceptedAt: now },
  senderProfile: { id: "sender", userId: key.userId, provider: "google_oauth", oauthRefreshToken: "token" },
  runs: [{ id: key.runId, status: "FAILED" }], status: "FAILED"
};

describe("sequence follow-ups", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.campaign.mockResolvedValue(campaign);
    mocks.jobs.mockImplementation(({ where }) => where.campaignRunId ? [sent] : []);
    mocks.suppressions.mockResolvedValue([]);
  });

  it.each(["SENT", "OPENED", "CLICKED"] as const)("allows a confirmed %s", status => {
    expect(canFollowUp({ ...sent, status })).toBe(true);
  });
  it.each(["PENDING", "RETRYING", "FAILED", "INVALID", "BOUNCED", "SUPPRESSED", "COMPLAINED"] as const)(
    "excludes %s even when a Gmail ID exists", status => {
      expect(canFollowUp({ ...sent, status })).toBe(false);
    }
  );
  it.each([
    { repliedAt: now }, { replyCount: 1 }, { providerMessageId: null }, { recipientEmail: "bad" },
    { metadata: { failureCode: "DELIVERY_UNCONFIRMED" } }, { metadata: { dsnAction: "failed" } },
    { metadata: { failureCategory: "HARD_BOUNCE_INVALID_RECIPIENT" } }, { lastError: "rejected" }
  ])("blocks evidence of non-delivery or a reply %j", evidence => {
    expect(canFollowUp({ ...sent, ...evidence })).toBe(false);
  });

  it("queues only the eligible, unique original recipients of a failed run", async () => {
    mocks.jobs.mockResolvedValueOnce([sent, sent, { ...sent, id: "other", replyCount: 1 }]);
    await scheduleFollowUp(key, input);
    expect(mocks.campaign.mock.calls[0][0].where).toEqual({ id: "seq", userId: "owner" });
    expect(mocks.jobs.mock.calls[0][0].where.inboundReplies).toEqual({ none: {} });
    expect(mocks.create.mock.calls[0][0].data.deliveries.createMany.data).toEqual([
      { recipientJobId: "job", email: "amy@example.org", originalMessageId: "gmail", dueAt: expect.any(Date) }
    ]);
  });
  it("excludes new suppressions and replies recorded on a sibling job", async () => {
    mocks.suppressions.mockResolvedValueOnce([{ email: "amy@example.org" }]);
    expect((await followUpAudience(key)).audience).toEqual([]);
    mocks.jobs.mockResolvedValueOnce([sent]).mockResolvedValueOnce([{ recipientEmail: "amy@example.org" }]);
    await expect(scheduleFollowUp(key, input)).rejects.toThrow("No eligible");
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it.each(["PAUSED", "CANCELLED", "QUEUED", "RUNNING", "WAITING_FOR_SLOT"])("blocks %s on either run or sequence", async status => {
    mocks.campaign.mockResolvedValueOnce({ ...campaign, status })
      .mockResolvedValueOnce({ ...campaign, runs: [{ id: key.runId, status }] });
    await expect(scheduleFollowUp(key, input)).rejects.toThrow();
    await expect(scheduleFollowUp(key, input)).rejects.toThrow();
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it("rejects inaccessible runs, stale previews, disconnected senders and restricted users", async () => {
    for (const row of [null, { ...campaign, runs: [{ id: "newer", status: "COMPLETED" }] },
      { ...campaign, senderProfile: { ...campaign.senderProfile, oauthRefreshToken: null } },
      { ...campaign, senderProfile: { ...campaign.senderProfile, userId: "different" } },
      { ...campaign, user: { ...campaign.user, launchesDisabled: true } }]) {
      mocks.campaign.mockResolvedValueOnce(row);
      await expect(scheduleFollowUp(key, input)).rejects.toThrow();
    }
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it("does not accept arbitrary recipients, subjects, or empty text", () => {
    for (const extra of [{ body: " " }, { subject: "new thread" }, { to: "elsewhere@example.org" }, { body: "x".repeat(5001) }]) {
      expect(followUpInput.safeParse({ ...input, ...extra }).success).toBe(false);
    }
  });
  it("rejects immediate, fractional and out-of-window waits even through the direct API", () => {
    for (const delayDays of [0, 0.5, 2.5, 11]) {
      expect(followUpInput.safeParse({ ...input, delayDays }).success).toBe(false);
      expect(() => followUpTime(delayDays, now)).toThrow();
    }
    expect(followUpInput.safeParse({ ...input, scheduledFor: null }).success).toBe(false);
    expect(followUpInput.safeParse({ ...input, delayDays: 1 }).success).toBe(true);
    expect(followUpTime(1, now).getTime()).toBe(now.getTime() + 86400000);
    expect(followUpTime(10, now).getTime()).toBe(now.getTime() + 10 * 86400000);
    expect(() => followUpTime(2, now, 3000)).toThrow();
  });
  it("turns concurrent duplicate schedules into a conflict and scopes cancellation to pending deliveries", async () => {
    mocks.create.mockRejectedValueOnce(new Prisma.PrismaClientKnownRequestError("Duplicate", { code: "P2002", clientVersion: "test" }));
    await expect(scheduleFollowUp(key, input)).rejects.toMatchObject({ status: 409 });
    await cancelFollowUp(key);
    expect(mocks.cancel.mock.calls[0][0].where).toMatchObject({
      runId: "r", status: "PENDING", followUp: { userId: "owner", run: { campaignId: "seq" } }
    });
  });
});
