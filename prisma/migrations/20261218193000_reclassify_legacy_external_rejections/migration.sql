-- Repair the explicitly reported legacy outcome during deploy. Generic Gmail
-- rejections are terminal delivery outcomes, NOT proof of a nonexistent
-- mailbox. Do not suppress addresses, delete records, change lastError, or
-- manufacture successful deliveries. More complex diagnostics are interpreted
-- by the shared TypeScript classifier and the scoped historical repair tool.
BEGIN;
CREATE TEMP TABLE "_sendloom_rejection_runs" ("id" text PRIMARY KEY) ON COMMIT DROP;

WITH corrected AS (
  UPDATE "RecipientJob" j
  SET "status" = 'INVALID',
      "nextRetryAt" = NULL,
      "metadata" = CASE WHEN jsonb_typeof(j."metadata") = 'object' THEN j."metadata" ELSE '{}'::jsonb END || jsonb_build_object(
        'historicalDeliveryCorrection', jsonb_build_object(
          'migration', '20261218193000',
          'status', j."status",
          'lastError', j."lastError",
          'nextRetryAt', j."nextRetryAt",
          'metadata', j."metadata"
        ),
        'deliveryClassification', jsonb_build_object(
          'reason', 'EXTERNAL_PROVIDER_REJECTED',
          'ownership', 'SENDING_PROVIDER',
          'disposition', 'Invalid',
          'retry', 'NEVER',
          'recipientValidity', 'UNKNOWN',
          'message', 'Gmail rejected this recipient.',
          'enhancedStatusCode', NULL,
          'smtpCode', NULL
        ),
        'retryable', false
      )
  WHERE j."status" = 'FAILED'
    AND lower(trim(j."lastError")) = 'gmail rejected this recipient.'
    AND COALESCE(j."metadata"->>'failureCode', 'GMAIL_SEND_REJECTED') = 'GMAIL_SEND_REJECTED'
    AND COALESCE(j."metadata"->>'failureCategory', 'GMAIL_SEND_REJECTED') = 'GMAIL_SEND_REJECTED'
    AND COALESCE(j."metadata"->>'retryable', 'false') <> 'true'
    AND COALESCE(j."metadata"#>>'{lastInternalError,retryable}', 'false') <> 'true'
    AND lower(trim(COALESCE(j."metadata"->>'providerErrorMessage', ''))) IN ('', 'gmail rejected this recipient.')
    AND lower(trim(COALESCE(j."metadata"#>>'{lastInternalError,message}', ''))) IN ('', 'gmail rejected this recipient.')
    AND COALESCE(j."metadata"->>'providerHttpStatus', '') NOT IN ('401','403','429','500','502','503','504')
    AND COALESCE(j."metadata"#>>'{lastInternalError,httpStatus}', '') NOT IN ('401','403','429','500','502','503','504')
    AND COALESCE(j."metadata"->>'providerErrorReason', '') = ''
    AND COALESCE(j."metadata"#>>'{lastInternalError,reason}', '') = ''
    AND (j."metadata" IS NULL OR jsonb_typeof(j."metadata") = 'object')
    AND j."metadata"->'historicalDeliveryCorrection' IS NULL
    AND j."replyCount" = 0
  RETURNING j."campaignRunId"
)
INSERT INTO "_sendloom_rejection_runs" ("id") SELECT DISTINCT "campaignRunId" FROM corrected;

-- Recompute, rather than increment, so replay is safe and totals are exact.
UPDATE "CampaignRun" r SET
  "sentCount" = c.sent,
  "openedCount" = c.opened,
  "clickedCount" = c.clicked,
  "failedCount" = c.failed,
  "invalidCount" = c.invalid,
  "suppressedCount" = c.suppressed
FROM (
  SELECT j."campaignRunId",
    count(*) FILTER (WHERE j."status" = 'SENT')::int AS sent,
    count(*) FILTER (WHERE j."status" = 'OPENED')::int AS opened,
    count(*) FILTER (WHERE j."status" = 'CLICKED')::int AS clicked,
    count(*) FILTER (WHERE j."status" = 'FAILED')::int AS failed,
    count(*) FILTER (WHERE j."status" = 'INVALID')::int AS invalid,
    count(*) FILTER (WHERE j."status" = 'SUPPRESSED')::int AS suppressed
  FROM "RecipientJob" j JOIN "_sendloom_rejection_runs" t ON t."id" = j."campaignRunId"
  GROUP BY j."campaignRunId"
) c WHERE r."id" = c."campaignRunId";
COMMIT;
