import { classifyDeliveryError, type DeliveryClassification, type DeliveryStage } from "@/lib/delivery-classification";
import type { FailureCode } from "@/lib/failures";

const MAX_DIAGNOSTIC_MESSAGE_LENGTH = 2048;

type GoogleApiErrorItem = {
  message?: unknown;
  reason?: unknown;
  domain?: unknown;
};

type GoogleApiErrorDetail = {
  "@type"?: unknown;
  reason?: unknown;
  domain?: unknown;
  metadata?: unknown;
};

export type GoogleApiErrorBody = {
  code?: unknown;
  message?: unknown;
  status?: unknown;
  errors?: GoogleApiErrorItem[];
  details?: GoogleApiErrorDetail[];
};

export type GmailSendFailureDiagnostic = {
  provider: "gmail";
  timestamp: string;
  httpStatus: number | null;
  code: string | null;
  status: string | null;
  reason: string | null;
  reasons?: string[];
  message: string | null;
  retryAfterSeconds: number | null;
};

export type GmailSendFailureMetadata = {
  provider: "gmail";
  deliveryClassification: DeliveryClassification;
  failureCategory: FailureCode;
  providerErrorCode: string | null;
  providerErrorReason: string | null;
  providerErrorStatus: string | null;
  providerHttpStatus: number | null;
  providerErrorMessage: string | null;
  providerRetryAfterSeconds: number | null;
  lastInternalError: GmailSendFailureDiagnostic & {
    failureCode: FailureCode;
    retryable: boolean;
  };
};

export class DeliveryStageError extends Error {
  constructor(message: string, public readonly deliveryStage: DeliveryStage) {
    super(message);
    this.name = "DeliveryStageError";
  }
}

export class GmailSendError extends Error {
  diagnostic: GmailSendFailureDiagnostic;

  constructor(message: string, diagnostic: GmailSendFailureDiagnostic) {
    super(message);
    this.name = "GmailSendError";
    this.diagnostic = diagnostic;
  }
}

function readString(value: unknown) {
  return typeof value === "string" && value.trim() ? sanitizeDiagnosticText(value) : null;
}

function readNumber(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function firstString(values: unknown[]) {
  for (const value of values) {
    const text = readString(value);
    if (text) {
      return text;
    }
  }

  return null;
}

export function sanitizeDiagnosticText(value: unknown) {
  let raw: string | undefined;
  try {
    raw = typeof value === "string" ? value : JSON.stringify(value);
  } catch {
    raw = String(value);
  }
  let text = raw ?? "";

  text = text
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [redacted]")
    .replace(
      /(access_token|refresh_token|id_token|client_secret|authorization)(["']?\s*[:=]\s*["']?)[^"',\s}]+/gi,
      "$1$2[redacted]"
    )
    .replace(/[A-Za-z0-9_-]{80,}/g, "[redacted-token]")
    .trim();

  if (text.length <= MAX_DIAGNOSTIC_MESSAGE_LENGTH) {
    return text;
  }

  return `${text.slice(0, MAX_DIAGNOSTIC_MESSAGE_LENGTH / 2 - 3)}...\n${text.slice(-MAX_DIAGNOSTIC_MESSAGE_LENGTH / 2)}`;
}

export function parseRetryAfterSeconds(value: string | null) {
  if (!value) {
    return null;
  }

  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.ceil(seconds);
  }

  const retryAt = new Date(value);
  if (!Number.isNaN(retryAt.getTime())) {
    return Math.max(0, Math.ceil((retryAt.getTime() - Date.now()) / 1000));
  }

  return null;
}

export function buildGmailApiFailureDiagnostic(
  apiError: GoogleApiErrorBody | undefined,
  options: {
    httpStatus: number;
    retryAfter?: string | null;
    fallbackMessage?: string;
    now?: Date;
  }
): GmailSendFailureDiagnostic {
  const errors = Array.isArray(apiError?.errors) ? apiError.errors : [];
  const details = Array.isArray(apiError?.details) ? apiError.details : [];
  const code = readNumber(apiError?.code) ?? options.httpStatus;

  return {
    provider: "gmail",
    timestamp: (options.now ?? new Date()).toISOString(),
    httpStatus: options.httpStatus,
    code: String(code),
    status: firstString([apiError?.status, details[0]?.["@type"]]),
    reason: firstString([
      errors[0]?.reason,
      details[0]?.reason,
      errors.find((entry) => typeof entry.reason === "string")?.reason,
      details.find((entry) => typeof entry.reason === "string")?.reason
    ]),
    reasons: [...new Set([...errors, ...details].map(entry => readString(entry.reason)).filter((reason): reason is string => Boolean(reason)))],
    message: sanitizeDiagnosticText([...new Set([apiError?.message, ...errors.map(entry => entry.message), ...details.map(entry => entry.metadata)].filter(Boolean).map(value => typeof value === "string" ? value : JSON.stringify(value)))].join("\n") || options.fallbackMessage || ""),
    retryAfterSeconds: parseRetryAfterSeconds(options.retryAfter ?? null)
  };
}

export function getGmailSendFailureDiagnostic(error: unknown): GmailSendFailureDiagnostic | null {
  if (error instanceof GmailSendError) {
    return error.diagnostic;
  }

  if (!error || typeof error !== "object") {
    return null;
  }

  const diagnostic = (error as { diagnostic?: unknown }).diagnostic;
  if (!diagnostic || typeof diagnostic !== "object" || Array.isArray(diagnostic)) {
    return null;
  }

  const record = diagnostic as Partial<GmailSendFailureDiagnostic>;
  if (record.provider !== "gmail") {
    return null;
  }

  return {
    provider: "gmail",
    timestamp: typeof record.timestamp === "string" ? record.timestamp : new Date().toISOString(),
    httpStatus: typeof record.httpStatus === "number" ? record.httpStatus : null,
    code: typeof record.code === "string" ? record.code : null,
    status: typeof record.status === "string" ? record.status : null,
    reason: typeof record.reason === "string" ? record.reason : null,
    reasons: Array.isArray(record.reasons) ? record.reasons.filter((value): value is string => typeof value === "string") : undefined,
    message: typeof record.message === "string" ? record.message : null,
    retryAfterSeconds: typeof record.retryAfterSeconds === "number" ? record.retryAfterSeconds : null
  };
}

function getErrorMessage(error: unknown) {
  if (error instanceof Error) {
    return error.message;
  }

  if (typeof error === "string") {
    return error;
  }

  return sanitizeDiagnosticText(error);
}

export function buildGmailSendFailureDiagnostic(error: unknown, now = new Date()): GmailSendFailureDiagnostic {
  const diagnostic = getGmailSendFailureDiagnostic(error);
  if (diagnostic) {
    return diagnostic;
  }

  return {
    provider: "gmail",
    timestamp: now.toISOString(),
    httpStatus: null,
    code: null,
    status: null,
    reason: null,
    message: sanitizeDiagnosticText(getErrorMessage(error)),
    retryAfterSeconds: null
  };
}

export function buildGmailSendFailureMetadata(
  error: unknown,
  classification: {
    failureCode: FailureCode;
    retryable: boolean;
  },
  now = new Date()
): GmailSendFailureMetadata {
  const diagnostic = buildGmailSendFailureDiagnostic(error, now);

  return {
    provider: "gmail",
    deliveryClassification: classifyGmailSendError(error),
    failureCategory: classification.failureCode,
    providerErrorCode: diagnostic.code,
    providerErrorReason: diagnostic.reason,
    providerErrorStatus: diagnostic.status,
    providerHttpStatus: diagnostic.httpStatus,
    providerErrorMessage: diagnostic.message,
    providerRetryAfterSeconds: diagnostic.retryAfterSeconds,
    lastInternalError: {
      ...diagnostic,
      failureCode: classification.failureCode,
      retryable: classification.retryable
    }
  };
}

export function getGmailErrorInspectionText(error: unknown) {
  const diagnostic = getGmailSendFailureDiagnostic(error);
  const parts = [
    getErrorMessage(error),
    diagnostic?.httpStatus,
    diagnostic?.code,
    diagnostic?.status,
    diagnostic?.reason,
    diagnostic?.message
  ];

  return parts
    .filter((part): part is string | number => typeof part === "string" || typeof part === "number")
    .map((part) => String(part).toLowerCase())
    .join(" ");
}

export function isInvalidRecipientDiagnosticText(text: string): boolean {
  return classifyDeliveryError({ diagnostic: text }).recipientValidity === "INVALID";
}

/**
 * Recipient-address rejection expressed in a synchronous Gmail send error.
 * The send attempt itself worked — Gmail (or the receiving server, relayed
 * through Gmail's response) refused the ADDRESS — so this is an address-quality
 * outcome, never a Sendloom system failure.
 */
export function isGmailInvalidRecipientLikeError(error: unknown) {
  return classifyGmailSendError(error).recipientValidity === "INVALID";
}

export function classifyGmailSendError(error: unknown, senderConnected = true): DeliveryClassification {
  const diagnostic = getGmailSendFailureDiagnostic(error);
  const stage = error instanceof DeliveryStageError ? error.deliveryStage : "submission";
  return classifyDeliveryError({
    provider: diagnostic ? "gmail" : null,
    diagnostic: diagnostic?.message ?? getErrorMessage(error),
    httpStatus: diagnostic?.httpStatus,
    apiReason: [diagnostic?.reason, ...(diagnostic?.reasons ?? []), diagnostic?.status].filter(Boolean).join(" "),
    senderDisconnected: !senderConnected,
    stage
  });
}

const ENHANCED_SMTP_STATUS_PATTERN = /\b[245]\.\d{1,3}\.\d{1,3}\b/;

/** SMTP enhanced status code (e.g. "5.1.1") from diagnostic text, when present. */
export function getEnhancedStatusCodeFromText(text: string): string | null {
  return text.match(ENHANCED_SMTP_STATUS_PATTERN)?.[0] ?? null;
}

/** SMTP enhanced status code (e.g. "5.1.1") from a send error, when present. */
export function getEnhancedStatusCodeFromError(error: unknown): string | null {
  return getEnhancedStatusCodeFromText(getGmailErrorInspectionText(error));
}

export function isGmailDailyLimitLikeError(error: unknown) {
  const normalized = getGmailErrorInspectionText(error);
  return (
    normalized.includes("daily user sending limit exceeded") ||
    normalized.includes("dailylimitexceeded") ||
    normalized.includes("daily limit exceeded") ||
    normalized.includes("mail sending limit exceeded") ||
    normalized.includes("550-5.4.5") ||
    normalized.includes("550 5.4.5")
  );
}

export function isGmailRateLimitLikeError(error: unknown) {
  const diagnostic = getGmailSendFailureDiagnostic(error);
  const normalized = getGmailErrorInspectionText(error);

  if (diagnostic?.httpStatus === 429) {
    return true;
  }

  return (
    normalized.includes("429") ||
    normalized.includes("rate limit") ||
    normalized.includes("user-rate limit exceeded") ||
    normalized.includes("userratelimitexceeded") ||
    normalized.includes("ratelimitexceeded") ||
    normalized.includes("quota exceeded") ||
    normalized.includes("quotaexceeded") ||
    normalized.includes("too many concurrent requests for user") ||
    normalized.includes("exceeded rate limits") ||
    normalized.includes("resource has been exhausted") ||
    normalized.includes("resource_exhausted") ||
    normalized.includes("too many requests") ||
    isGmailDailyLimitLikeError(error)
  );
}

export function isGmailTemporaryLikeError(error: unknown) {
  const diagnostic = getGmailSendFailureDiagnostic(error);
  const normalized = getGmailErrorInspectionText(error);

  if (diagnostic?.httpStatus && diagnostic.httpStatus >= 500 && diagnostic.httpStatus <= 504) {
    return true;
  }

  return (
    normalized.includes("timeout") ||
    normalized.includes("timed out") ||
    normalized.includes("temporar") ||
    normalized.includes("unavailable") ||
    normalized.includes("try again later") ||
    normalized.includes("backend error") ||
    normalized.includes("backenderror") ||
    normalized.includes("internal error") ||
    normalized.includes("internalerror") ||
    normalized.includes("econnreset") ||
    normalized.includes("etimedout") ||
    normalized.includes("socket hang up") ||
    normalized.includes("fetch failed") ||
    // 500/502/503/504 expressed only in free-text error strings (the structured
    // httpStatus path above covers GmailSendError diagnostics).
    /\b50[0234]\b/.test(normalized)
  );
}

export function getGmailRetryAfterDate(error: unknown, fallbackMs: number, now = new Date()) {
  const diagnostic = getGmailSendFailureDiagnostic(error);
  const retryAfterMs =
    typeof diagnostic?.retryAfterSeconds === "number" ? diagnostic.retryAfterSeconds * 1000 : fallbackMs;

  return new Date(now.getTime() + retryAfterMs);
}
