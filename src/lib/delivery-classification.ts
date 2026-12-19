// Provider-independent disposition. A rejection of a message is NOT proof
// that the address is bad. Only address-specific evidence permits suppression.
export const DELIVERY_REASONS = [
  "INVALID_RECIPIENT", "RECIPIENT_NOT_FOUND", "RECIPIENT_DIRECTORY_REJECTED",
  "INVALID_DOMAIN", "MAILBOX_DISABLED", "MAILBOX_FULL", "EXTERNAL_PROVIDER_REJECTED",
  "RECIPIENT_POLICY_REJECTED", "EXTERNAL_SENDER_BLOCKED", "SPAM_REJECTED",
  "SENDER_REPUTATION_REJECTED", "CONTENT_REJECTED", "ATTACHMENT_REJECTED",
  "SPF_FAILED", "DKIM_FAILED", "DMARC_FAILED", "TLS_ERROR", "DNS_ERROR",
  "RELAY_DENIED", "SENDING_LIMIT_EXCEEDED", "RATE_LIMITED", "AUTHENTICATION_ERROR",
  "RECIPIENT_RATE_LIMITED", "DELIVERY_DELAYED", "DELIVERY_EXPIRED", "DELIVERY_UNKNOWN",
  "INTERNAL_APPLICATION_ERROR", "UNKNOWN_PROVIDER_ERROR"
] as const;
export type DeliveryReason = typeof DELIVERY_REASONS[number];
export type FailureOwnership = "SENDLOOM_INTERNAL" | "SENDING_PROVIDER" | "RECEIVING_PROVIDER" | "SENDER_CONFIGURATION" | "UNKNOWN";
export type DeliveryDisposition = "Invalid" | "Deferred" | "Paused" | "Needs attention" | "Delivery unconfirmed";
export type RetryEligibility = "NEVER" | "SAFE" | "AFTER_ACCOUNT_RECOVERY" | "PROVIDER_MANAGED";
export type DeliveryStage = "pre-send" | "submission" | "accepted" | "dsn" | "historical";

export type DeliveryEvidence = {
  diagnostic?: string | null;
  smtpCode?: number | null;
  enhancedStatusCode?: string | null;
  httpStatus?: number | null;
  apiReason?: string | null;
  provider?: string | null;
  remoteHost?: string | null;
  action?: string | null;
  stage?: DeliveryStage;
  internal?: boolean;
  senderDisconnected?: boolean;
};
export type DeliveryClassification = {
  reason: DeliveryReason;
  ownership: FailureOwnership;
  disposition: DeliveryDisposition;
  retry: RetryEligibility;
  recipientValidity: "INVALID" | "UNKNOWN";
  message: string;
  enhancedStatusCode: string | null;
  smtpCode: number | null;
};

export function classifyDeliveryError(input: DeliveryEvidence): DeliveryClassification {
  const diagnostic = input.diagnostic ?? "";
  const text = [diagnostic, input.apiReason, input.remoteHost].filter(Boolean).join(" ").toLowerCase();
  const provider = input.provider?.toLowerCase() ?? "";
  const stage = input.stage ?? "historical";
  const action = input.action?.toLowerCase();
  const enhanced = input.enhancedStatusCode ?? diagnostic.match(/\b[245]\.\d{1,3}\.\d{1,3}\b/)?.[0] ?? null;
  // Match SMTP response prefixes, including multiline replies. Do not confuse
  // HTTP statuses, arbitrary numeric IDs, or port numbers with SMTP replies.
  const smtpMatch = diagnostic.match(/(?:^|\s|[;:])([45]\d{2})(?=[ -]+(?:\S)|$)/);
  const httpLike = /\b(?:http|internal server error|bad gateway|service unavailable|gateway timeout)\b/i.test(diagnostic);
  const smtp = input.smtpCode ?? (smtpMatch && (enhanced || !input.httpStatus && (!httpLike || /(?:^|\n)[45]\d{2}-/.test(diagnostic))) ? Number(smtpMatch[1]) : null);
  const isTemporary = enhanced?.startsWith("4.") || (smtp !== null && smtp >= 400 && smtp < 500);
  const isPermanent = enhanced?.startsWith("5.") || (smtp !== null && smtp >= 500 && smtp < 600);
  const externalOwner: FailureOwnership = input.remoteHost ? "RECEIVING_PROVIDER" : provider ? "SENDING_PROVIDER" : "UNKNOWN";

  const result = (
    reason: DeliveryReason, disposition: DeliveryDisposition, message: string,
    ownership: FailureOwnership = externalOwner, retry: RetryEligibility = "NEVER",
    invalid = false
  ): DeliveryClassification => ({
    reason, ownership, disposition, message, retry, recipientValidity: invalid ? "INVALID" : "UNKNOWN",
    enhancedStatusCode: enhanced, smtpCode: smtp
  });
  const rejected = (reason: DeliveryReason, message: string, invalid = false, owner: FailureOwnership = externalOwner) =>
    result(reason, "Invalid", message, owner, "NEVER", invalid);
  const deferred = (reason: DeliveryReason, message: string) =>
    result(reason, "Deferred", message, externalOwner, stage === "dsn" || stage === "accepted" ? "PROVIDER_MANAGED" : "SAFE");
  const unknown = (reason: DeliveryReason = "DELIVERY_UNKNOWN", ownership: FailureOwnership = "UNKNOWN") =>
    result(reason, "Delivery unconfirmed", "Email delivery could not be confirmed.", ownership);

  if (input.internal || stage === "pre-send" && !input.senderDisconnected && !/invalid_grant|reconnect|token.*(?:expired|revoked)|invalid credentials/.test(text)) {
    return result("INTERNAL_APPLICATION_ERROR", "Needs attention", "An internal processing issue occurred.", "SENDLOOM_INTERNAL");
  }
  if (/accessnotconfigured|service_disabled|api (?:has not been used|is disabled)|gmail api.*(?:not been used|disabled)/.test(text)) {
    return result("INTERNAL_APPLICATION_ERROR", "Needs attention", "Gmail API configuration needs attention.", "SENDLOOM_INTERNAL");
  }
  if (action === "delivered" || action === "relayed" || action === "expanded" || enhanced?.startsWith("2.")) return unknown();
  if (input.senderDisconnected || input.httpStatus === 401 || smtp === 535 ||
      /invalid_grant|token (?:has been |is )?(?:expired|revoked)|refresh token|reconnect(?:ed)?\b|invalid credentials|insufficient(?: authentication)? scopes|insufficientpermissions|autherror/.test(text)) {
    return result("AUTHENTICATION_ERROR", "Paused", "Reconnect your Gmail account.", "SENDER_CONFIGURATION", "AFTER_ACCOUNT_RECOVERY");
  }
  if (input.httpStatus === 429 || /(?:daily|mail|user) (?:user )?sending limit|dailylimitexceeded|daily limit exceeded|\b5\.4\.5\b|(?:user)?ratelimitexceeded|quotaexceeded|resource_exhausted|too many concurrent requests|too many requests|too many concurrent requests for user|exceeded rate limits|user-rate limit exceeded|resource has been exhausted|quota exceeded for (?:user|sender)|\b429\s+rate limit/.test(text)) {
    return result(/daily|sending limit|5\.4\.5/.test(text) ? "SENDING_LIMIT_EXCEEDED" : "RATE_LIMITED", "Paused",
      provider === "gmail" ? "Gmail sending limit reached." : "Sending provider limit reached.", "SENDING_PROVIDER", stage === "dsn" ? "PROVIDER_MANAGED" : "SAFE");
  }

  // A server can be retrying a DSN-delayed submission already. A final DSN
  // with a transient enhanced code means the original attempt is over.
  if (action === "failed" && isTemporary) {
    return rejected("DELIVERY_EXPIRED", "Delivery attempts expired.");
  }
  const mailboxFull = /mailbox (?:is )?full|mailbox storage|over ?quota|mailbox quota|\b[45]\.2\.2\b/.test(text) || /^[45]\.2\.2$/.test(enhanced ?? "");
  if (action === "delayed" || isTemporary) {
    if (mailboxFull) return deferred("MAILBOX_FULL", "Recipient mailbox is full.");
    if (/\brp-00[123]\b|throttl|rate limit|recipient thread limit|receiving (?:email|mail) too quickly|receiving (?:email|mail) at a rate/.test(text)) {
      return deferred("RECIPIENT_RATE_LIMITED", "Receiving mail server temporarily throttled delivery.");
    }
    return deferred("DELIVERY_DELAYED", "Receiving mail server temporarily unavailable.");
  }

  // Transport failures after submission can be ambiguous even when an HTTP
  // gateway returns 5xx. Retrying a non-idempotent messages.send is unsafe.
  if (stage === "accepted" || /timeout|timed out|socket hang up|econnreset|etimedout|fetch failed|network error/.test(text)) {
    return unknown();
  }
  // Enhanced SMTP status is stronger than a generic API HTTP status, but a
  // bare HTTP 5xx is not a terminal mail rejection.
  if (!enhanced && (input.httpStatus != null && input.httpStatus >= 500 || /\b50[0234]\s+(?:internal server error|service unavailable|bad gateway|gateway timeout)|\binternalerror\b/i.test(text))) {
    return unknown("UNKNOWN_PROVIDER_ERROR", "SENDING_PROVIDER");
  }
  const finalEvidence = isPermanent || action === "failed" ||
    /gmail rejected this recipient|recipient rejected by gmail|invalid (?:to header|recipient)|recipient (?:email )?address rejected|no such (?:user|mailbox)|user unknown|unknown user|address not found|address couldn't be found|mailbox not found|recipient not found|(?:user|recipient|mailbox|email account|account that you tried to reach) does(?:n't| not) exist/.test(text);

  if (finalEvidence) {
    if (/relay(?:ing)? (?:access )?(?:denied|not permitted|not allowed|prohibited)|unable to relay|relay access denied/.test(text))
      return rejected("RELAY_DENIED", "Email rejected by mail server routing policy.", false);
    if (/\bspf\b/.test(text) && /fail|reject|denied|unauthenticated/.test(text) && !/\bdkim\b|\bdmarc\b/.test(text))
      return rejected("SPF_FAILED", "Email rejected due to sender authentication.", false, "SENDER_CONFIGURATION");
    if (/\bdmarc\b/.test(text)) return rejected("DMARC_FAILED", "Email rejected due to sender authentication.", false, "SENDER_CONFIGURATION");
    if (/\bdkim\b/.test(text) && !/\bspf\b/.test(text)) return rejected("DKIM_FAILED", "Email rejected due to sender authentication.", false, "SENDER_CONFIGURATION");
    if (enhanced === "5.7.26" || /spf|dkim|unauthenticated|authentication (?:failed|required)/.test(text))
      return rejected("AUTHENTICATION_ERROR", "Email rejected due to sender authentication.", false, "SENDER_CONFIGURATION");
    if (/\b(?:tls|starttls|dane|mta-sts)\b|certificate (?:expired|invalid)/.test(text))
      return rejected("TLS_ERROR", "Email rejected due to mail server security configuration.");
    if (enhanced === "5.4.1" && /recipient address rejected|directory.based edge block/.test(text))
      return rejected("RECIPIENT_DIRECTORY_REJECTED", "Recipient address rejected by Microsoft.", true);
    if (enhanced === "5.1.2" || /domain (?:not found|does not exist)|\bnxdomain\b|no mx(?: record)?/.test(text))
      return rejected("INVALID_DOMAIN", "Recipient email domain rejected.", true);
    if (enhanced === "5.1.3" || /invalid to header|invalid recipient (?:email )?address syntax/.test(text))
      return rejected("INVALID_RECIPIENT", "Invalid recipient email address.", true);
    if (enhanced === "5.1.10") return rejected("RECIPIENT_NOT_FOUND", "Recipient address not found.", true);
    if (enhanced === "5.1.1" || enhanced === "5.1.6" ||
        /no such (?:user|mailbox)|user unknown|unknown user|recipient not found|mailbox not found|bad destination mailbox|(?:mailbox|user|recipient|email account|account that you tried to reach) does(?:n't| not) exist|address couldn't be found|user doesn't have a yahoo\.com account|user does not have a yahoo\.com account/.test(text))
      return rejected("RECIPIENT_NOT_FOUND", /yahoo/.test(text + provider) ? "Recipient rejected by Yahoo." : "Email address rejected.", true);
    if (enhanced === "5.2.1" || /mailbox disabled/.test(text))
      return rejected("MAILBOX_DISABLED", "Recipient mailbox is unavailable.", true);
    if (mailboxFull) return rejected("MAILBOX_FULL", "Recipient mailbox is full.");
    if (/attachment|message too (?:large|big)|message size exceeds/.test(text) || enhanced === "5.3.4")
      return rejected("ATTACHMENT_REJECTED", "Email rejected due to message size or attachment policy.");
    if (/sender (?:address )?(?:rejected|blocked|denied)|\b5\.1\.[78]\b/.test(text))
      return rejected("EXTERNAL_SENDER_BLOCKED", "Email rejected by mail server sender policy.", false);
    if (/reputation|block[ -]?list|blacklist|denylist|\bsc-00[234]\b/.test(text))
      return rejected("SENDER_REPUTATION_REJECTED", "Email rejected by provider security policy.");
    if (/spam|junk|bulk mail/.test(text)) return rejected("SPAM_REJECTED", "Email rejected by provider security policy.");
    if (/content rejected|message content/.test(text) || enhanced?.startsWith("5.6."))
      return rejected("CONTENT_REJECTED", "Email rejected by mail server content policy.");
    if (/policy|prohibited|access denied|not authorized|blocked|\bsc-001\b/.test(text) || enhanced?.startsWith("5.7."))
      return rejected("RECIPIENT_POLICY_REJECTED", "Email rejected by the receiving mail server.");
    if (/invalid recipient|recipient address rejected|\baddress rejected\b|address not found|unable to receive mail/.test(text) && !/sender|from address/.test(text))
      return rejected("INVALID_RECIPIENT", "Email address rejected.", true);
    if (/dns failure|dns lookup failed/.test(text)) return rejected("DNS_ERROR", "Mail server DNS lookup failed.");
    if (/gmail rejected this recipient|recipient rejected by gmail/.test(text))
      return rejected("EXTERNAL_PROVIDER_REJECTED", "Gmail rejected this recipient.", false, "SENDING_PROVIDER");
    // A bare SMTP response code does not identify a cause or prove a mailbox
    // invalid; a final DSN/enhanced failure does confirm rejection.
    if (action === "failed" || enhanced?.startsWith("5.") || smtp && /[a-z]{3}/.test(diagnostic.replace(/smtp/gi, "")))
      return rejected("EXTERNAL_PROVIDER_REJECTED", "Email rejected by the receiving mail server.");
  }
  if (input.httpStatus === 400 && /malformed request|invalid argument|bad request|invalid payload/.test(text))
    return result("INTERNAL_APPLICATION_ERROR", "Needs attention", "An internal processing issue occurred.", "SENDLOOM_INTERNAL");
  if (input.httpStatus === 403 && /domainpolicy|forbidden|permission_denied/.test(text))
    return result("AUTHENTICATION_ERROR", "Paused", "Check your Gmail account permissions.", "SENDER_CONFIGURATION", "AFTER_ACCOUNT_RECOVERY");
  if (/mailbox full|temporar|try again later|service unavailable|backenderror|backend error/.test(text))
    return deferred("DELIVERY_DELAYED", "Mail provider temporarily unavailable.");
  return unknown(input.httpStatus ? "UNKNOWN_PROVIDER_ERROR" : "DELIVERY_UNKNOWN", input.httpStatus ? "SENDING_PROVIDER" : "UNKNOWN");
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
function string(value: unknown): string | null { return typeof value === "string" ? value : null; }
function number(value: unknown): number | null { return typeof value === "number" ? value : null; }

export type StoredDeliveryOutcome = { status: string; metadata?: unknown; lastError?: string | null };

/** Shared read-time compatibility path for historical records and all UI/analytics. */
export function classifyStoredDeliveryFailure(job: StoredDeliveryOutcome): DeliveryClassification | null {
  const m = record(job.metadata);
  if (!["FAILED", "INVALID", "RETRYING", "BOUNCED", "SUPPRESSED", "SENT", "OPENED"].includes(job.status)) return null;
  const classification = record(m.deliveryClassification);
  if (DELIVERY_REASONS.includes(classification.reason as DeliveryReason) && typeof classification.disposition === "string") {
    return classification as DeliveryClassification;
  }
  const code = string(m.failureCode);
  const category = string(m.failureCategory);
  const old = record(m.lastInternalError);
  if (code === "HARD_BOUNCE_RECIPIENT" || category?.startsWith("HARD_BOUNCE")) {
    return classifyDeliveryError({ diagnostic: "Invalid recipient", stage: "historical" });
  }
  if (["SENT", "OPENED", "SUPPRESSED"].includes(job.status)) return null;
  if (code === "INVALID_RECIPIENT_EMAIL" || job.status === "INVALID" && !code && !job.lastError)
    return classifyDeliveryError({ diagnostic: "Invalid recipient" });
  if (code === "INTERNAL_APPLICATION_ERROR" || code && /^(?:QUEUE_|DATABASE_|ATTACHMENT_|MISSING_|UNRESOLVED_|EMPTY_|REDIS_|APP_|SESSION_|GOOGLE_OAUTH_|MAIL_PROVIDER_)/.test(code))
    return classifyDeliveryError({ internal: true });
  if (code && /GMAIL_(?:TOKEN_EXPIRED|PROFILE_DISCONNECTED|REFRESH_FAILED)/.test(code))
    return classifyDeliveryError({ senderDisconnected: true, provider: "gmail" });
  if (code === "GMAIL_RATE_LIMITED" || code === "GMAIL_DAILY_SAFETY_LIMIT")
    return classifyDeliveryError({ httpStatus: 429, provider: "gmail" });
  // Prefer the provider evidence to generic user-safe legacy copy. An old
  // catch-all code does not prove that a malformed request was rejected at RCPT.
  const detailed = [string(m.providerErrorMessage), string(old.message)].filter(Boolean).join("\n");
  const diagnostic = detailed || job.lastError || "";
  let outcome = classifyDeliveryError({
    diagnostic, enhancedStatusCode: string(m.enhancedStatusCode),
    httpStatus: number(m.providerHttpStatus) ?? number(old.httpStatus),
    apiReason: string(m.providerErrorReason) ?? string(old.reason),
    provider: string(m.provider) ?? string(old.provider), stage: "historical"
  });
  if (category === "POLICY_REJECTION" || category === "SPAM_REJECTION" || category === "SENDER_AUTHENTICATION_FAILURE") {
    outcome = classifyDeliveryError({ diagnostic: category === "SPAM_REJECTION" ? "spam rejected" : category === "SENDER_AUTHENTICATION_FAILURE" ? "SPF failed" : "policy rejected", action: "failed", stage: "dsn" });
  }
  if (!detailed && code === "GMAIL_SEND_REJECTED" && !diagnostic)
    outcome = classifyDeliveryError({ diagnostic: "Gmail rejected this recipient." });
  if (code === "GMAIL_TEMPORARY_FAILURE" && !detailed && (!job.lastError || /couldn.t send the email right now|temporarily unavailable/i.test(job.lastError)))
    outcome = classifyDeliveryError({ diagnostic: "temporary provider unavailable" });
  return outcome;
}

/** Effective reporting status; persisted legacy states need no destructive rewrite. */
export function effectiveRecipientStatus(job: StoredDeliveryOutcome): string {
  const result = classifyStoredDeliveryFailure(job);
  if (result?.disposition === "Invalid") return "INVALID";
  if (result?.disposition === "Needs attention" && job.status === "INVALID") return "FAILED";
  if (result && ["SENT", "OPENED"].includes(job.status)) return "FAILED";
  return job.status;
}
