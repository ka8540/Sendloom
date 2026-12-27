import { afterEach, describe, expect, it, vi } from "vitest";
import type { Prisma, RecipientJob } from "@prisma/client";
import { validDelay, delayLabel } from "@/lib/follow-up-delay";
import { queueConfirmedReply, renderFollowUp, snapshotFollowUp } from "./automatic-follow-ups";
import { startWake } from "./follow-up-wakeup";
import { advanceFollowUpRun } from "./follow-up-run";

const m = vi.hoisted(() => ({
  send: vi.fn(),
  readRun: vi.fn(),
  next: vi.fn(),
  originals: vi.fn(),
  replies: vi.fn(),
  claim: vi.fn()
}));
vi.mock("@vercel/queue", () => ({ send: m.send }));
vi.mock("@/lib/db", () => ({
  prisma: { campaignRun: { findUnique: m.readRun }, followUpDelivery: { findFirst: m.next } }
}));
vi.mock("@/services/campaigns", () => ({ processCampaignRun: m.originals }));
vi.mock("@/services/sequence-limits", () => ({ claimDueRunOrWait: m.claim }));
vi.mock("@/services/follow-up-delivery", () => ({ processDueFollowUps: m.replies }));
vi.mock("@/services/bounces", () => ({
  senderHasBounceReadScope: (sender: { oauthScope: string }) => sender.oauthScope === "read"
}));
vi.mock("@/lib/env", () => ({ env: { FOLLOW_UP_MIN_DELAY_MINUTES: 1 } }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
  vi.resetAllMocks();
});

describe("automatic replies", () => {
  it("accepts only whole days from one through ten", () => {
    for (let days = 1; days <= 10; days++) expect(validDelay(days * 1440)).toBe(true);
    for (const value of [0, -1, 0.5, 61, 1439, 1441, 25 * 60, 2881, 11 * 1440, 28 * 1440]) expect(validDelay(value)).toBe(false);
    expect([1, 120, 1440, 4320].map(delayLabel)).toEqual(["1 minute", "2 hours", "one day", "three days"]);
  });
  it("requires mailbox access and snapshots only a template owned by the sequence owner", async () => {
    const findFirst = vi
      .fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValue({ name: "Check in", format: "PLAIN_TEXT", htmlBody: "Hi {{name}}", subject: "Ignored" });
    const tx = { template: { findFirst } } as unknown as Prisma.TransactionClient;
    const choice = { templateId: "template", delayMinutes: 1440 };
    await expect(snapshotFollowUp(tx, "me", { oauthScope: null }, choice)).rejects.toThrow("Reconnect");
    await expect(snapshotFollowUp(tx, "me", { oauthScope: "read" }, choice)).rejects.toThrow("saved");
    expect(findFirst).toHaveBeenCalledWith({ where: { userId: "me", id: "template" } });
    const template = await snapshotFollowUp(tx, "me", { oauthScope: "read" }, choice);
    expect(template).not.toHaveProperty("subject");
    expect(renderFollowUp(template, { name: "Sam" })).toContain("Hi Sam");
    expect(renderFollowUp(template, {})).toBeNull();
  });
  it("rejects an invalid clock before creating a plan", async () => {
    await expect(snapshotFollowUp({} as Prisma.TransactionClient, "me", { oauthScope: "read" }, {
      templateId: "follow", delayMinutes: 1440, sendTime: "25:00:00", timeZone: "UTC"
    })).rejects.toThrow("valid follow-up time");
  });

  it("uses the run's saved time on the recipient's next local date", async () => {
    const createMany = vi.fn();
    const tx = {
      sequenceFollowUp: { findUnique: async () => ({ delayMinutes: 1440, sendTime: "09:30:05", timeZone: "America/Phoenix" }) },
      followUpDelivery: { createMany }
    } as unknown as Prisma.TransactionClient;
    const job = { campaignRunId: "run", id: "a", recipientEmail: "a@example.org", followUpHtml: "Hi" } as RecipientJob;
    await queueConfirmedReply(tx, job, "one", new Date("2026-12-27T05:00:00Z"));
    expect(createMany.mock.calls[0][0]).toMatchObject({
      skipDuplicates: true, data: [{ dueAt: new Date("2026-12-27T16:30:05Z"), originalMessageId: "one" }]
    });
  });
  it("starts a separate clock per confirmation without overwriting a previous delivery", async () => {
    const createMany = vi.fn();
    const tx = {
      sequenceFollowUp: { findUnique: async () => ({ delayMinutes: 1440 }) },
      followUpDelivery: { createMany }
    } as unknown as Prisma.TransactionClient;
    const job = {
      campaignRunId: "run",
      id: "a",
      recipientEmail: "A@example.org",
      followUpHtml: "Hi"
    } as RecipientJob;
    await queueConfirmedReply(tx, job, "first", new Date(0));
    await queueConfirmedReply(
      tx,
      { ...job, id: "b", followUpHtml: "", recipientEmail: "b@example.org" },
      "second",
      new Date(10000)
    );
    expect(createMany.mock.calls[0][0]).toMatchObject({
      skipDuplicates: true,
      data: [{ email: "a@example.org", dueAt: new Date(86400000), originalMessageId: "first" }]
    });
    expect(createMany.mock.calls[1][0]).toMatchObject({
      skipDuplicates: true,
      data: [{ dueAt: new Date(86410000), status: "SKIPPED" }]
    });
  });
});

const run = {
  status: "COMPLETED",
  campaign: {
    userId: "me",
    status: "COMPLETED",
    templateSnapshot: { followUp: { delayMinutes: 4320 } },
    senderProfile: { oauthRefreshToken: "fixture" }
  }
};
describe("background delivery", () => {
  it.each(["preview", "production"])("wakes %s without a tab and splits long waits", async (env) => {
    vi.stubEnv("VERCEL_ENV", env);
    await startWake("run", new Date(Date.now() + 10 * 86400000));
    expect(m.send).toHaveBeenCalledWith(
      "sendloom-follow-ups",
      { runId: "run" },
      expect.objectContaining({ idempotencyKey: "run-start", delaySeconds: 6 * 86400 })
    );
  });
  it("reuses the publish key when acknowledgement is lost", async () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    m.send.mockRejectedValueOnce(new Error("timeout")).mockResolvedValueOnce({});
    await startWake("run", new Date());
    expect(m.send).toHaveBeenCalledTimes(2);
    expect(m.send.mock.calls[0][2].idempotencyKey).toEqual(m.send.mock.calls[1][2].idempotencyKey);
  });
  it("does not process paused, cancelled, missing or unconfigured runs", async () => {
    for (const value of [
      null,
      { ...run, status: "CANCELLED" },
      { ...run, campaign: { ...run.campaign, status: "PAUSED" } },
      { ...run, campaign: { ...run.campaign, templateSnapshot: {} } }
    ]) {
      m.readRun.mockResolvedValueOnce(value);
      await advanceFollowUpRun("run", "message");
    }
    expect(m.originals).not.toHaveBeenCalled();
    expect(m.replies).not.toHaveBeenCalled();
    expect(m.send).not.toHaveBeenCalled();
  });
  it("checks a scheduled run's time and concurrency gate before advancing originals", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    const queued = { ...run, status: "QUEUED", campaign: { ...run.campaign, status: "SCHEDULED" } };
    m.readRun.mockResolvedValueOnce({ ...queued, scheduledFor: new Date(300000) }).mockResolvedValueOnce(queued);
    m.claim.mockResolvedValue("waiting");
    await advanceFollowUpRun("run", "first");
    expect(m.claim).not.toHaveBeenCalled();
    expect(m.send.mock.calls[0][2].delaySeconds).toBe(300);
    await advanceFollowUpRun("run", "second");
    expect(m.claim).toHaveBeenCalled();
    expect(m.originals).not.toHaveBeenCalled();
    expect(m.replies).not.toHaveBeenCalled();
  });
  it("limits work to one run and stops scheduling when no pending deliveries remain", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    m.readRun.mockResolvedValue(run);
    m.next.mockResolvedValueOnce({ status: "PENDING", dueAt: new Date(15000) }).mockResolvedValueOnce(null);
    await advanceFollowUpRun("run", "wake");
    await advanceFollowUpRun("run", "again");
    expect(m.originals).not.toHaveBeenCalled();
    expect(m.replies).toHaveBeenCalledWith({ runId: "run", deadline: 35000 });
    expect(m.send).toHaveBeenCalledTimes(1);
    expect(m.send.mock.calls[0][2]).toMatchObject({ delaySeconds: 15, idempotencyKey: "run-wake" });
  });
});
