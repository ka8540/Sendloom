-- Preserve existing blocks without inventing dates or attributing them to a message.
ALTER TABLE "Suppression"
  ADD COLUMN "optedOutAt" TIMESTAMP(3),
  ADD COLUMN "optOutCampaignId" TEXT,
  ADD COLUMN "optOutKind" TEXT;

CREATE INDEX "Suppression_userId_optedOutAt_idx" ON "Suppression"("userId", "optedOutAt");
