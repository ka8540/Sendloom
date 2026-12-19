import { describe, expect, it } from "vitest";
import { classifyDeliveryError, classifyStoredDeliveryFailure, effectiveRecipientStatus } from "@/lib/delivery-classification";
import { buildRecipientActivityItem } from "@/lib/recipient-activity";
import { summarizeOverviewRun } from "@/lib/recipient-overview-disposition";
import { isManuallyRetriableFailedJob } from "@/lib/retry-eligibility";
import { buildGmailApiFailureDiagnostic, GmailSendError, classifyGmailSendError } from "@/lib/gmail-errors";

describe("delivery classifier", () => {
  it.each([
    ["Gmail rejected this recipient.", "EXTERNAL_PROVIDER_REJECTED", false],
    ["550 5.4.1 Recipient address rejected: Access denied", "RECIPIENT_DIRECTORY_REJECTED", true],
    ["550 5.4.1 Relay access denied", "RELAY_DENIED", false],
    ["550 5.1.1 The email account that you tried to reach does not exist", "RECIPIENT_NOT_FOUND", true],
    ["550 5.1.10 RESOLVER.ADR.RecipientNotFound", "RECIPIENT_NOT_FOUND", true],
    ["553 5.1.2 bad destination system address", "INVALID_DOMAIN", true],
    ["553 5.1.3 bad destination syntax", "INVALID_RECIPIENT", true],
    ["550 5.7.1 policy rejection", "RECIPIENT_POLICY_REJECTED", false],
    ["550 5.7.26 unauthenticated SPF and DKIM", "AUTHENTICATION_ERROR", false],
    ["554 Yahoo: no such user", "RECIPIENT_NOT_FOUND", true],
    ["554 Yahoo policy rejection", "RECIPIENT_POLICY_REJECTED", false],
    ["550 SC-001", "RECIPIENT_POLICY_REJECTED", false],
    ["550 Mimecast Invalid Recipient", "INVALID_RECIPIENT", true],
    ["550 Proofpoint user unknown", "RECIPIENT_NOT_FOUND", true],
    ["554-gmx.net service unavailable\n554-IP address is block listed.\n554 For explanation visit https://postmaster.gmx.net/en/case", "SENDER_REPUTATION_REJECTED", false],
    ["550 5.7.1 DMARC policy rejected", "DMARC_FAILED", false],
    ["550 5.7.1 SPF failed", "SPF_FAILED", false],
    ["550 5.7.1 DKIM failed", "DKIM_FAILED", false],
    ["552 5.3.4 Message too large", "ATTACHMENT_REJECTED", false]
  ] as const)("classifies %s with separate recipient validity", (diagnostic, reason, invalid) => {
    expect(classifyDeliveryError({ diagnostic })).toMatchObject({
      reason, disposition: "Invalid", recipientValidity: invalid ? "INVALID" : "UNKNOWN", retry: "NEVER"
    });
  });

  it.each(["421 RP-001", "452 4.2.2 mailbox full", "451 4.7.1 recipient temporarily unavailable"])(
    "defers temporary server responses without suppressing %s", diagnostic => {
      expect(classifyDeliveryError({ diagnostic })).toMatchObject({ disposition: "Deferred", recipientValidity: "UNKNOWN", retry: "SAFE" });
    }
  );

  it("handles nested Gmail API throttling, authorization, and unknown submission outcomes", () => {
    const nested = buildGmailApiFailureDiagnostic({ code: 403, errors: [{ reason: "userRateLimitExceeded" }] }, { httpStatus: 403, retryAfter: "120" });
    expect(classifyGmailSendError(new GmailSendError("rejected", nested))).toMatchObject({ disposition: "Paused", reason: "RATE_LIMITED" });
    expect(nested.retryAfterSeconds).toBe(120);
    expect(classifyDeliveryError({ httpStatus: 401 })).toMatchObject({ disposition: "Paused", reason: "AUTHENTICATION_ERROR" });
    expect(classifyDeliveryError({ httpStatus: 429 })).toMatchObject({ disposition: "Paused", recipientValidity: "UNKNOWN" });
    expect(classifyDeliveryError({ diagnostic: "socket hang up", stage: "submission" })).toMatchObject({ disposition: "Delivery unconfirmed", retry: "NEVER" });
    expect(classifyDeliveryError({ httpStatus: 502, stage: "submission" })).toMatchObject({ disposition: "Delivery unconfirmed", retry: "NEVER" });
    expect(classifyDeliveryError({ diagnostic: "something undocumented", stage: "submission" })).toMatchObject({ disposition: "Delivery unconfirmed", ownership: "UNKNOWN" });
    expect(classifyDeliveryError({ stage: "pre-send", diagnostic: "Attachment file not found" })).toMatchObject({ disposition: "Needs attention", ownership: "SENDLOOM_INTERNAL" });
  });

  it("does not resend a delayed DSN already managed by the provider", () => {
    expect(classifyDeliveryError({ stage: "dsn", action: "delayed", enhancedStatusCode: "4.2.2", diagnostic: "mailbox full" })).toMatchObject({
      disposition: "Deferred", recipientValidity: "UNKNOWN", retry: "PROVIDER_MANAGED"
    });
  });

  it("repairs the reported legacy row in UI, filtering, retries and rollups", () => {
    const job = {
      id: "legacy", recipientEmail: "person@example.com", recipientName: null,
      status: "FAILED", lastError: "Gmail rejected this recipient.",
      metadata: { failureCode: "GMAIL_SEND_REJECTED", retryable: false },
      updatedAt: new Date("2026-12-17T18:36:00Z"), retryCount: 0, nextRetryAt: null
    };
    expect(classifyStoredDeliveryFailure(job)).toMatchObject({ recipientValidity: "UNKNOWN", disposition: "Invalid" });
    expect(buildRecipientActivityItem(job)).toMatchObject({
      statusLabel: "Invalid", message: "Gmail rejected this recipient.", tone: "neutral",
      detailLabel: null, isIssue: false, retryable: false
    });
    expect(effectiveRecipientStatus(job)).toBe("INVALID");
    expect(isManuallyRetriableFailedJob(job)).toBe(false);
    expect(summarizeOverviewRun({ totalRecipients: 2, sentCount: 2, failedCount: 1, invalidCount: 0, suppressedCount: 0,
      recipientJobs: [job, { status: "SENT" }]
    })).toEqual({ sent: 1, skipped: 1, needsAttention: 0, pending: 0 });
    const ambiguous = { ...job, metadata: { ...job.metadata, providerErrorMessage: "network timeout" } };
    expect(buildRecipientActivityItem(ambiguous).statusLabel).toBe("Delivery unconfirmed");
    expect(isManuallyRetriableFailedJob(ambiguous)).toBe(false);
  });
});
