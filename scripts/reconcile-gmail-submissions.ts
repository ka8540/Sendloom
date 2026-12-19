/**
 * Historical, evidence-only quota reconciliation. Dry run is the default.
 * Usage: npx tsx scripts/reconcile-gmail-submissions.ts [--apply|--rollback]
 * Run only against an explicitly chosen database after taking a backup.
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const mode = process.argv.includes("--apply") ? "apply" : process.argv.includes("--rollback") ? "rollback" : "dry-run";
if (process.argv.includes("--apply") && process.argv.includes("--rollback")) {
  throw new Error("Choose either --apply or --rollback.");
}

type Candidate = {
  id: string;
  userId: string | null;
  senderProfileId: string;
  campaignId: string;
  campaignRunId: string;
  submittedAt: Date;
  outcome: string;
};

async function main() {
  if (mode === "rollback") {
    // Never restore capacity inside the active window during a rollback.
    const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const result = await prisma.gmailSubmission.deleteMany({ where: {
      attemptId: { startsWith: "historical-rejection:" }, submittedAt: { lt: cutoff }
    } });
    console.log(`Removed ${result.count} expired historical reconciliation rows. Active and live submission rows were untouched.`);
    return;
  }

  // A generated RFC Message-ID plus a structured Gmail response (or an
  // explicit uncertain submission) establishes a request attempt. A mutable
  // recipient status, generic text, or updatedAt alone is never enough.
  const candidates = await prisma.$queryRaw<Candidate[]>`
    SELECT j."id", c."userId", c."senderProfileId", c."id" AS "campaignId",
      r."id" AS "campaignRunId",
      COALESCE(
        CASE WHEN j."metadata"->>'submissionStartedAt' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T'
          THEN (j."metadata"->>'submissionStartedAt')::timestamp END,
        CASE WHEN j."metadata"->>'lastAttemptAt' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T'
          THEN (j."metadata"->>'lastAttemptAt')::timestamp END
      ) AS "submittedAt",
      CASE WHEN j."metadata"->>'failureCode' = 'DELIVERY_UNCONFIRMED' THEN 'UNCERTAIN' ELSE 'REJECTED' END AS "outcome"
    FROM "RecipientJob" j
    JOIN "CampaignRun" r ON r."id" = j."campaignRunId"
    JOIN "Campaign" c ON c."id" = r."campaignId"
    WHERE c."senderProfileId" IS NOT NULL
      AND j."providerMessageId" IS NULL
      AND NULLIF(j."metadata"->>'rfcMessageId', '') IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM "GmailSubmission" s WHERE s."attemptId" = j."metadata"->>'rfcMessageId')
      AND NOT EXISTS (SELECT 1 FROM "SendLedger" l WHERE l."recipientJobId" = j."id" AND l."messageId" IS NOT NULL)
      AND (
        (CASE WHEN j."metadata"->>'providerHttpStatus' ~ '^[0-9]{3}$'
          THEN (j."metadata"->>'providerHttpStatus')::int END BETWEEN 400 AND 599
          AND j."metadata"->>'providerHttpStatus' NOT IN ('401', '403', '429'))
        OR j."metadata"->>'failureCode' = 'DELIVERY_UNCONFIRMED'
      )
      AND (j."metadata"->>'submissionStartedAt' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T'
        OR j."metadata"->>'lastAttemptAt' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T')
  `;
  console.log(`${candidates.length} historical Gmail submissions have usable request and timestamp evidence.`);
  if (mode === "dry-run") {
    console.log("Dry run only. Pass --apply to insert idempotent quota rows.");
    return;
  }

  const result = await prisma.gmailSubmission.createMany({
    data: candidates.map((candidate) => ({
      attemptId: `historical-rejection:${candidate.id}`,
      userId: candidate.userId,
      senderProfileId: candidate.senderProfileId,
      campaignId: candidate.campaignId,
      campaignRunId: candidate.campaignRunId,
      recipientJobId: candidate.id,
      submittedAt: candidate.submittedAt,
      outcome: candidate.outcome,
      chargeable: true
    })),
    skipDuplicates: true
  });
  console.log(`Inserted ${result.count} new rows; existing rows were left unchanged.`);
}

main().finally(() => prisma.$disconnect()).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
