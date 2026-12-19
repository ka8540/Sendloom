-- Run with psql -X -v ON_ERROR_STOP=1 against an isolated test database only.
-- Temp tables shadow real tables; search_path guards against production schema use.
SET search_path = pg_temp;
CREATE TEMP TABLE "RecipientJob" (
  "id" text PRIMARY KEY, "campaignRunId" text NOT NULL,
  "status" text NOT NULL, "lastError" text, "metadata" jsonb,
  "nextRetryAt" timestamp, "updatedAt" timestamp NOT NULL, "replyCount" int DEFAULT 0
);
CREATE TEMP TABLE "CampaignRun" (
  "id" text PRIMARY KEY, "sentCount" int, "openedCount" int, "clickedCount" int,
  "failedCount" int, "invalidCount" int, "suppressedCount" int
);
INSERT INTO "CampaignRun" VALUES ('run',1,0,0,3,0,0);
INSERT INTO "RecipientJob" VALUES
 ('generic','run','FAILED','Gmail rejected this recipient.','{"failureCode":"GMAIL_SEND_REJECTED","retryable":false}',NULL,'2026-12-17 18:36:00',0),
 ('internal','run','FAILED','Gmail rejected this recipient.','{"failureCode":"GMAIL_SEND_REJECTED","providerErrorMessage":"Attachment read failed"}',NULL,'2026-12-17 18:36:00',0),
 ('unknown','run','FAILED','Gmail rejected this recipient.','{"failureCode":"GMAIL_SEND_REJECTED","providerHttpStatus":503}',NULL,'2026-12-17 18:36:00',0),
 ('sent','run','SENT',NULL,NULL,NULL,'2026-12-17 18:36:00',0);
\ir ../../prisma/migrations/20261218193000_reclassify_legacy_external_rejections/migration.sql
\ir ../../prisma/migrations/20261218193000_reclassify_legacy_external_rejections/migration.sql
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM "RecipientJob" WHERE "id"='generic' AND "status"='INVALID'
    AND "metadata"#>>'{deliveryClassification,recipientValidity}'='UNKNOWN'
    AND "lastError"='Gmail rejected this recipient.' AND "updatedAt"='2026-12-17 18:36:00')
    OR NOT EXISTS (SELECT 1 FROM "CampaignRun" WHERE "id"='run' AND "invalidCount"=1 AND "failedCount"=2 AND "sentCount"=1)
    OR (SELECT count(*) FROM "RecipientJob" WHERE "status"='FAILED')<>2
    THEN RAISE EXCEPTION 'migration assertion failed'; END IF;
END $$;
\ir rollback-legacy-external-rejections.sql
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM "RecipientJob" WHERE "id"='generic' AND "status"='FAILED'
    AND "metadata"='{"failureCode":"GMAIL_SEND_REJECTED","retryable":false}'::jsonb)
    OR NOT EXISTS (SELECT 1 FROM "CampaignRun" WHERE "id"='run' AND "invalidCount"=0 AND "failedCount"=3 AND "sentCount"=1)
    THEN RAISE EXCEPTION 'rollback assertion failed'; END IF;
END $$;
