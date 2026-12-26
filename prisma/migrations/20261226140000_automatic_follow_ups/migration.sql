-- Existing manually scheduled replies retain their body and delivery state.
ALTER TABLE "SequenceFollowUp" ADD COLUMN "templateName" TEXT, ADD COLUMN "delayMinutes" INTEGER;
ALTER TABLE "RecipientJob" ADD COLUMN "followUpHtml" TEXT;
