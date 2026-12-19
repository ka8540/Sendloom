CREATE TABLE "public"."GmailSubmission" (
  "attemptId" TEXT NOT NULL,
  "userId" TEXT,
  "senderProfileId" TEXT NOT NULL,
  "campaignId" TEXT,
  "campaignRunId" TEXT,
  "recipientJobId" TEXT,
  "sendLedgerId" TEXT,
  "submittedAt" TIMESTAMP(3) NOT NULL,
  "outcome" TEXT NOT NULL DEFAULT 'UNCERTAIN',
  "chargeable" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "GmailSubmission_pkey" PRIMARY KEY ("attemptId")
);

CREATE UNIQUE INDEX "GmailSubmission_sendLedgerId_key" ON "public"."GmailSubmission"("sendLedgerId");
CREATE INDEX "GmailSubmission_senderProfileId_chargeable_submittedAt_idx" ON "public"."GmailSubmission"("senderProfileId", "chargeable", "submittedAt");
CREATE INDEX "GmailSubmission_userId_chargeable_submittedAt_idx" ON "public"."GmailSubmission"("userId", "chargeable", "submittedAt");
CREATE INDEX "GmailSubmission_recipientJobId_idx" ON "public"."GmailSubmission"("recipientJobId");

-- Historical accepted sends are read from SendLedger during rollout. This
-- additive backfill makes the new ledger self-contained without moving a
-- mutable recipient timestamp into the rolling window. Legacy rows are only
-- copied when their original send time was recorded in recipient metadata.
INSERT INTO "public"."GmailSubmission" (
  "attemptId", "userId", "senderProfileId", "campaignId", "campaignRunId",
  "recipientJobId", "sendLedgerId", "submittedAt", "outcome", "chargeable"
)
SELECT
  'ledger:' || l."id", COALESCE(l."userId", c."userId"), COALESCE(l."senderProfileId", c."senderProfileId"), l."campaignId", l."campaignRunId",
  l."recipientJobId", l."id",
  CASE WHEN l."id" LIKE 'legacy_%' THEN
    COALESCE(
      CASE WHEN r."metadata"->>'resolvedAt' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T' THEN (r."metadata"->>'resolvedAt')::timestamp END,
      CASE WHEN r."metadata"->>'sentAt' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T' THEN (r."metadata"->>'sentAt')::timestamp END
    )
  ELSE l."sentAt" END,
  'ACCEPTED', true
FROM "public"."SendLedger" l
LEFT JOIN "public"."RecipientJob" r ON r."id" = l."recipientJobId"
LEFT JOIN "public"."Campaign" c ON c."id" = l."campaignId"
WHERE COALESCE(l."senderProfileId", c."senderProfileId") IS NOT NULL
  AND l."messageId" IS NOT NULL
  AND (l."id" NOT LIKE 'legacy_%' OR
    (r."metadata"->>'resolvedAt' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T' OR
     r."metadata"->>'sentAt' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T'))
ON CONFLICT DO NOTHING;
