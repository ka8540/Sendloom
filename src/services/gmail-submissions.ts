import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";

import { prisma } from "@/lib/db";
import { commitSendReservation, type DailySendLimitScope } from "@/lib/daily-send-limit";
import { classifyGmailSendError, GmailSendError } from "@/lib/gmail-errors";

export function sendLedgerIdForAttempt(attemptId: string) {
  return `gmail_${createHash("sha256").update(attemptId).digest("hex")}`;
}

export type GmailSubmissionContext = {
  scope: DailySendLimitScope;
  reservationId: string;
  attemptId: string;
  campaignId?: string;
  campaignRunId?: string;
  recipientJobId?: string;
};

/** Persist before the non-idempotent Gmail POST. An uncertain crash still costs a slot. */
export async function startGmailSubmission(context: GmailSubmissionContext) {
  if (!context.scope.senderProfileId) throw new Error("A connected Gmail sender is required for quota accounting.");
  const submittedAt = new Date();
  try {
    await prisma.gmailSubmission.create({
      data: {
        attemptId: context.attemptId,
        userId: context.scope.userId ?? null,
        senderProfileId: context.scope.senderProfileId,
        campaignId: context.campaignId ?? null,
        campaignRunId: context.campaignRunId ?? null,
        recipientJobId: context.recipientJobId ?? null,
        sendLedgerId: sendLedgerIdForAttempt(context.attemptId),
        submittedAt,
        outcome: "UNCERTAIN",
        chargeable: true
      }
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new Error("This Gmail submission attempt was already recorded; refusing a duplicate POST.");
    }
    throw error;
  }
  try {
    await commitSendReservation(context.scope, context.reservationId, context.attemptId, submittedAt);
  } catch (error) {
    // Gmail has not been called. Preserve an audit row but exclude this failed
    // handoff from the budget; the worker releases its reservation in catch.
    await settleGmailSubmission(context.attemptId, "EXCLUDED");
    throw error;
  }
}

/** Only explicit authentication and rate-limit responses prove no chargeable submission. */
export function isConfirmedPreSubmissionRejection(error: unknown) {
  if (!(error instanceof GmailSendError)) return false;
  const status = error.diagnostic.httpStatus;
  if (status === 401 || status === 429) return true;
  if (status !== 403) return false;
  const reason = classifyGmailSendError(error).reason;
  return reason === "AUTHENTICATION_ERROR" || reason === "RATE_LIMITED";
}

export function gmailSubmissionFailureOutcome(error: unknown): "REJECTED" | "UNCERTAIN" | "EXCLUDED" {
  if (isConfirmedPreSubmissionRejection(error)) return "EXCLUDED";
  if (!(error instanceof GmailSendError)) return "UNCERTAIN";
  const status = error.diagnostic.httpStatus;
  return status !== null && status !== undefined && status < 500 ? "REJECTED" : "UNCERTAIN";
}

export async function settleGmailSubmission(attemptId: string, outcome: "ACCEPTED" | "REJECTED" | "UNCERTAIN" | "EXCLUDED") {
  await prisma.gmailSubmission.updateMany({
    where: { attemptId, outcome: "UNCERTAIN" },
    data: { outcome, chargeable: outcome !== "EXCLUDED" }
  });
}
