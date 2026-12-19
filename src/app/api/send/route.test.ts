import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireApiUser: vi.fn(), rateLimit: vi.fn(), getDefaultUserSender: vi.fn(),
  reserveSendCapacity: vi.fn(), releaseSendReservation: vi.fn(),
  sendEmail: vi.fn(), startGmailSubmission: vi.fn(), settleGmailSubmission: vi.fn(),
  recordSendOnLedger: vi.fn(), markSenderRequiresReconnect: vi.fn()
}));
vi.mock("@/lib/api-auth", () => ({ requireApiUser: mocks.requireApiUser }));
vi.mock("@/lib/rate-limit", () => ({ rateLimit: mocks.rateLimit, createRateLimitResponse: vi.fn() }));
vi.mock("@/services/senders", () => ({ getDefaultUserSender: mocks.getDefaultUserSender, markSenderRequiresReconnect: mocks.markSenderRequiresReconnect }));
vi.mock("@/lib/daily-send-limit", () => ({ reserveSendCapacity: mocks.reserveSendCapacity, releaseSendReservation: mocks.releaseSendReservation }));
vi.mock("@/lib/provider", () => ({
  generateRfcMessageId: () => "<test@example.com>", sendEmail: mocks.sendEmail,
  GMAIL_RECONNECT_ERROR: "Reconnect", getUserSafeGmailSendError: () => "Send failed", isGmailReconnectError: () => false
}));
vi.mock("@/services/gmail-submissions", () => ({
  startGmailSubmission: mocks.startGmailSubmission, settleGmailSubmission: mocks.settleGmailSubmission,
  gmailSubmissionFailureOutcome: () => "UNCERTAIN"
}));
vi.mock("@/services/send-ledger", () => ({ recordSendOnLedger: mocks.recordSendOnLedger }));
vi.mock("@/components/email-template", () => ({ renderEmailTemplate: () => "<p>Test</p>" }));
vi.mock("@/lib/env", () => ({ env: { DEFAULT_FROM_NAME: "Sendloom" } }));

import { POST } from "./route";

const request = () => new Request("http://localhost/api/send", { method: "POST", headers: { "content-length": "0" } });
beforeEach(() => {
  vi.resetAllMocks();
  mocks.requireApiUser.mockResolvedValue({ user: { id: "user_1", email: "user@example.com" } });
  mocks.rateLimit.mockResolvedValue({ allowed: true });
  mocks.getDefaultUserSender.mockResolvedValue({ id: "sender_1", fromEmail: "sender@example.com", oauthRefreshToken: "token", name: "Sender" });
  mocks.reserveSendCapacity.mockResolvedValue({ allowed: true, reservationId: "reservation_1", remaining: 1 });
  mocks.sendEmail.mockImplementation(async (args) => { await args.onSubmissionStart(); return { data: { id: "gmail_1" } }; });
});

describe("test Gmail send quota", () => {
  it("reserves, persists before POST, and records accepted delivery separately", async () => {
    const order: string[] = [];
    mocks.startGmailSubmission.mockImplementation(async () => { order.push("persist"); });
    mocks.sendEmail.mockImplementation(async (args) => {
      await args.onSubmissionStart(); order.push("gmail"); return { data: { id: "gmail_1" } };
    });
    const response = await POST(request());
    expect(response?.status).toBe(200);
    expect(order).toEqual(["persist", "gmail"]);
    expect(mocks.reserveSendCapacity).toHaveBeenCalledWith({ userId: "user_1", senderProfileId: "sender_1" });
    expect(mocks.settleGmailSubmission).toHaveBeenCalledWith("<test@example.com>", "ACCEPTED");
    expect(mocks.recordSendOnLedger).toHaveBeenCalledWith(expect.objectContaining({ attemptId: "<test@example.com>", messageId: "gmail_1" }));
  });

  it("does not call Gmail when capacity is exhausted", async () => {
    mocks.reserveSendCapacity.mockResolvedValue({ allowed: false, window: { ledgerAvailable: true, resetAt: null } });
    expect((await POST(request()))?.status).toBe(429);
    expect(mocks.sendEmail).not.toHaveBeenCalled();
  });

  it("releases a reservation when local preparation fails before POST", async () => {
    mocks.sendEmail.mockRejectedValueOnce(new Error("local preparation failed"));
    expect((await POST(request()))?.status).toBe(500);
    expect(mocks.releaseSendReservation).toHaveBeenCalledWith({ userId: "user_1", senderProfileId: "sender_1" }, "reservation_1");
    expect(mocks.startGmailSubmission).not.toHaveBeenCalled();
  });
});
