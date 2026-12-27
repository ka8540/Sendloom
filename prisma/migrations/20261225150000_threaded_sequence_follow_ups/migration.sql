-- CreateEnum
CREATE TYPE "FollowUpStatus" AS ENUM ('PENDING', 'SUBMITTING', 'SENT', 'SKIPPED', 'FAILED', 'UNCONFIRMED', 'CANCELLED');

-- CreateTable
CREATE TABLE "SequenceFollowUp" (
    "runId" TEXT NOT NULL,
    "senderProfileId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "scheduledFor" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SequenceFollowUp_pkey" PRIMARY KEY ("runId")
);

-- CreateTable
CREATE TABLE "FollowUpDelivery" (
    "recipientJobId" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "originalMessageId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "status" "FollowUpStatus" NOT NULL DEFAULT 'PENDING',
    "dueAt" TIMESTAMP(3) NOT NULL,
    "attemptId" TEXT,
    "messageId" TEXT,
    "reason" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FollowUpDelivery_pkey" PRIMARY KEY ("recipientJobId")
);

-- CreateIndex
CREATE UNIQUE INDEX "FollowUpDelivery_attemptId_key" ON "FollowUpDelivery"("attemptId");

-- CreateIndex
CREATE INDEX "FollowUpDelivery_status_dueAt_idx" ON "FollowUpDelivery"("status", "dueAt");

-- CreateIndex
CREATE UNIQUE INDEX "FollowUpDelivery_runId_email_key" ON "FollowUpDelivery"("runId", "email");

-- AddForeignKey
ALTER TABLE "SequenceFollowUp" ADD CONSTRAINT "SequenceFollowUp_runId_fkey" FOREIGN KEY ("runId") REFERENCES "CampaignRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FollowUpDelivery" ADD CONSTRAINT "FollowUpDelivery_recipientJobId_fkey" FOREIGN KEY ("recipientJobId") REFERENCES "RecipientJob"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FollowUpDelivery" ADD CONSTRAINT "FollowUpDelivery_runId_fkey" FOREIGN KEY ("runId") REFERENCES "SequenceFollowUp"("runId") ON DELETE CASCADE ON UPDATE CASCADE;
