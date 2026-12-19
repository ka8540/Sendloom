-- Execute only during an approved rollback with writes paused. This does not
-- delete suppressions or revert more recent delivery evidence.
BEGIN;
CREATE TEMP TABLE "_sendloom_rejection_runs" ("id" text PRIMARY KEY) ON COMMIT DROP;
WITH reverted AS (
  UPDATE "RecipientJob" j
  SET "status" = 'FAILED',
      "nextRetryAt" = (j."metadata"#>>'{historicalDeliveryCorrection,nextRetryAt}')::timestamp,
      "metadata" = NULLIF(j."metadata"#>'{historicalDeliveryCorrection,metadata}', 'null'::jsonb)
  WHERE j."status" = 'INVALID'
    AND j."metadata"#>>'{historicalDeliveryCorrection,migration}' = '20261218193000'
    AND j."metadata"#>>'{deliveryClassification,reason}' = 'EXTERNAL_PROVIDER_REJECTED'
    AND j."lastError" IS NOT DISTINCT FROM j."metadata"#>>'{historicalDeliveryCorrection,lastError}'
    AND j."nextRetryAt" IS NULL
    AND j."replyCount" = 0
    AND j."metadata" - 'historicalDeliveryCorrection' - 'deliveryClassification' - 'retryable'
        = COALESCE(NULLIF(j."metadata"#>'{historicalDeliveryCorrection,metadata}', 'null'::jsonb), '{}'::jsonb)
          - 'deliveryClassification' - 'retryable'
  RETURNING j."campaignRunId"
)
INSERT INTO "_sendloom_rejection_runs" ("id") SELECT DISTINCT "campaignRunId" FROM reverted;
UPDATE "CampaignRun" r SET
  "failedCount" = c.failed, "invalidCount" = c.invalid
FROM (
  SELECT j."campaignRunId",
    count(*) FILTER (WHERE j."status" = 'FAILED')::int AS failed,
    count(*) FILTER (WHERE j."status" = 'INVALID')::int AS invalid
  FROM "RecipientJob" j JOIN "_sendloom_rejection_runs" t ON t."id" = j."campaignRunId"
  GROUP BY j."campaignRunId"
) c WHERE r."id" = c."campaignRunId";
COMMIT;
