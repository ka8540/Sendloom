import { getFailureSeverity, getHumanReadableFailureMessage, type FailureCode } from "@/lib/failures";
import { classifyGmailSendError } from "@/lib/gmail-errors";

export const MAX_RETRY_ATTEMPTS = 3;

const RETRYABLE_FAILURES = new Set<FailureCode>([
  "GMAIL_RATE_LIMITED",
  "GMAIL_TEMPORARY_FAILURE",
  "QUEUE_PROCESSING_FAILED",
  "DATABASE_UNAVAILABLE",
  "DATABASE_WRITE_FAILED",
  "REPLY_SYNC_FAILED",
  "OPEN_TRACKING_FAILED",
  "CLICK_TRACKING_FAILED"
]);

const RETRY_DELAYS_MINUTES: Partial<Record<FailureCode, number[]>> = {
  GMAIL_RATE_LIMITED: [15, 30, 60],
  GMAIL_TEMPORARY_FAILURE: [5, 15, 30],
  QUEUE_PROCESSING_FAILED: [5, 15, 30],
  DATABASE_UNAVAILABLE: [5, 15, 30],
  DATABASE_WRITE_FAILED: [5, 15, 30],
  REPLY_SYNC_FAILED: [5, 15, 30],
  OPEN_TRACKING_FAILED: [5, 15, 30],
  CLICK_TRACKING_FAILED: [5, 15, 30]
};

export function isRetryableFailure(code: FailureCode) {
  return RETRYABLE_FAILURES.has(code);
}

export function getNextRetryAt(code: FailureCode, retryCount: number, now = new Date()) {
  if (!isRetryableFailure(code) || retryCount >= MAX_RETRY_ATTEMPTS) {
    return null;
  }

  const delays = RETRY_DELAYS_MINUTES[code] ?? [5, 15, 30];
  const delayMinutes = delays[Math.min(retryCount, delays.length - 1)] ?? delays[delays.length - 1] ?? 5;
  return new Date(now.getTime() + delayMinutes * 60_000);
}

export function classifySendFailure(error: unknown, options: { senderConnected: boolean }): FailureCode {
  const result = classifyGmailSendError(error, options.senderConnected);
  if (!options.senderConnected) return "GMAIL_PROFILE_DISCONNECTED";
  if (result.disposition === "Paused") {
    return result.reason === "AUTHENTICATION_ERROR" ? "GMAIL_PROFILE_DISCONNECTED" : "GMAIL_RATE_LIMITED";
  }
  if (result.recipientValidity === "INVALID") return "HARD_BOUNCE_RECIPIENT";
  if (result.disposition === "Invalid") return "GMAIL_SEND_REJECTED";
  if (result.disposition === "Deferred" && result.retry === "SAFE") return "GMAIL_TEMPORARY_FAILURE";
  if (result.reason === "INTERNAL_APPLICATION_ERROR") return "INTERNAL_APPLICATION_ERROR";
  return "DELIVERY_UNCONFIRMED";
}

export { getFailureSeverity, getHumanReadableFailureMessage };
