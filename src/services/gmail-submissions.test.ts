import { Prisma } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { createMock, updateManyMock, commitMock } = vi.hoisted(() => ({
  createMock: vi.fn(), updateManyMock: vi.fn(), commitMock: vi.fn()
}));
vi.mock("@/lib/db", () => ({ prisma: { gmailSubmission: { create: createMock, updateMany: updateManyMock } } }));
vi.mock("@/lib/daily-send-limit", () => ({ commitSendReservation: commitMock }));

import { GmailSendError } from "@/lib/gmail-errors";
import {
  gmailSubmissionFailureOutcome,
  isConfirmedPreSubmissionRejection,
  sendLedgerIdForAttempt,
  settleGmailSubmission,
  startGmailSubmission
} from "@/services/gmail-submissions";

const context = {
  scope: { userId: "user_1", senderProfileId: "sender_1" },
  reservationId: "reservation_1",
  attemptId: "<attempt@example.com>",
  campaignId: "campaign_1",
  campaignRunId: "run_1",
  recipientJobId: "job_1"
};

beforeEach(() => vi.resetAllMocks());

describe("durable Gmail submission accounting", () => {
  it("creates chargeable evidence before committing the Redis reservation", async () => {
    const events: string[] = [];
    createMock.mockImplementation(async () => { events.push("persist"); });
    commitMock.mockImplementation(async () => { events.push("commit"); });
    await startGmailSubmission(context);
    expect(events).toEqual(["persist", "commit"]);
    expect(createMock.mock.calls[0][0].data).toMatchObject({
      attemptId: context.attemptId, senderProfileId: "sender_1",
      recipientJobId: "job_1", outcome: "UNCERTAIN", chargeable: true,
      sendLedgerId: sendLedgerIdForAttempt(context.attemptId)
    });
  });

  it("does not release or send again when the attempt ID already exists", async () => {
    createMock.mockRejectedValueOnce(new Prisma.PrismaClientKnownRequestError("duplicate", {
      code: "P2002", clientVersion: "test"
    }));
    await expect(startGmailSubmission(context)).rejects.toThrow("duplicate POST");
    expect(commitMock).not.toHaveBeenCalled();
  });

  it("does not release the reservation if persistence fails", async () => {
    createMock.mockRejectedValueOnce(new Error("database unavailable"));
    await expect(startGmailSubmission(context)).rejects.toThrow("database unavailable");
    expect(commitMock).not.toHaveBeenCalled();
  });

  it("excludes an attempt when Redis handoff fails before the Gmail POST", async () => {
    commitMock.mockRejectedValueOnce(new Error("redis unavailable"));
    await expect(startGmailSubmission(context)).rejects.toThrow("redis unavailable");
    expect(updateManyMock).toHaveBeenCalledWith({
      where: { attemptId: context.attemptId, outcome: "UNCERTAIN" },
      data: { outcome: "EXCLUDED", chargeable: false }
    });
  });

  it("settles a chargeable rejection without changing its original submittedAt", async () => {
    await settleGmailSubmission(context.attemptId, "REJECTED");
    expect(updateManyMock.mock.calls[0][0]).toEqual({
      where: { attemptId: context.attemptId, outcome: "UNCERTAIN" },
      data: { outcome: "REJECTED", chargeable: true }
    });
  });

  it("excludes a proven authorization or rate-limit refusal", async () => {
    await settleGmailSubmission(context.attemptId, "EXCLUDED");
    expect(updateManyMock.mock.calls[0][0].data).toEqual({ outcome: "EXCLUDED", chargeable: false });
  });

  it.each([401, 429])("treats HTTP %i as a confirmed pre-submission refusal", (status) => {
    expect(isConfirmedPreSubmissionRejection(new GmailSendError("refused", { httpStatus: status } as never))).toBe(true);
    expect(gmailSubmissionFailureOutcome(new GmailSendError("refused", { httpStatus: status } as never))).toBe("EXCLUDED");
  });

  it("excludes a classified 403 authorization refusal", () => {
    const error = new GmailSendError("insufficient authentication scopes", {
      httpStatus: 403, reason: "insufficientPermissions"
    } as never);
    expect(gmailSubmissionFailureOutcome(error)).toBe("EXCLUDED");
  });

  it.each([400, 500, 503])("charges HTTP %i as submitted or uncertain", (status) => {
    expect(isConfirmedPreSubmissionRejection(new GmailSendError("refused", { httpStatus: status } as never))).toBe(false);
    expect(gmailSubmissionFailureOutcome(new GmailSendError("refused", { httpStatus: status } as never)))
      .toBe(status >= 500 ? "UNCERTAIN" : "REJECTED");
  });

  it("keeps a timeout chargeable when no Gmail response proves rejection", () => {
    expect(isConfirmedPreSubmissionRejection(new Error("request timed out"))).toBe(false);
    expect(gmailSubmissionFailureOutcome(new Error("request timed out"))).toBe("UNCERTAIN");
  });
});
