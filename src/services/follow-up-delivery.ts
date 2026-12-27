import type { FollowUpDelivery, FollowUpStatus, Prisma } from "@prisma/client";

import { MINUTES_PER_DAY, MIN_FOLLOW_UP_DAYS, MAX_FOLLOW_UP_DAYS, validDelay } from "@/lib/follow-up-delay";
import { prisma } from "@/lib/db";
import { reserveSendCapacity, releaseSendReservation } from "@/lib/daily-send-limit";
import { UnsafeReplyThread } from "@/lib/gmail";
import { classifyGmailSendError, getEnhancedStatusCodeFromError, getGmailRetryAfterDate } from "@/lib/gmail-errors";
import { generateRfcMessageId, sendEmail } from "@/lib/provider";
import { getSendWindowKey, consumeSendWindow } from "@/lib/rate-limit";
import { convertTemplateBody } from "@/lib/templates";
import { finished, FollowUpError, followUpAudience } from "@/services/follow-ups";
import { startGmailSubmission, settleGmailSubmission, gmailSubmissionFailureOutcome } from "@/services/gmail-submissions";
import { recordSendOnLedger } from "@/services/send-ledger";
import { recordInvalidRecipientSuppression } from "@/services/suppressions";

type Delivery = FollowUpDelivery & {
  original: { followUpHtml: string | null };
  followUp: { delayMinutes: number | null; senderProfileId: string; userId: string; body: string; run: { campaignId: string } };
};

async function currentTarget(item: Delivery) {
  const { userId, senderProfileId, run } = item.followUp;
  const { sender, audience } = await followUpAudience({
    userId, campaignId: run.campaignId, runId: item.runId
  }, item.recipientJobId, item.followUp.delayMinutes != null);
  const [job] = audience;
  if (!job || sender.id !== senderProfileId || job.originalMessageId !== item.originalMessageId || job.email !== item.email) {
    throw new UnsafeReplyThread();
  }
  return { sender, job };
}

const minute = 60_000;

// A pending lease is recoverable. Once a POST could have started, even a
// timeout or a crash must never put that recipient back in the send queue.
async function dispatch(item: Delivery) {
  const { recipientJobId, runId, followUp } = item;
  const { userId, senderProfileId, body, run: { campaignId } } = followUp;
  const scope = { userId, senderProfileId };
  const context = { scope, campaignId, campaignRunId: runId, recipientJobId };
  const dueAt = new Date(Date.now() + 2 * minute);
  const claimed = await prisma.followUpDelivery.updateMany({
    where: { recipientJobId, status: "PENDING", dueAt: item.dueAt }, data: { dueAt }
  });
  if (!claimed.count) return;
  const pending = { recipientJobId, status: "PENDING" as const, dueAt };
  const defer = (retryAt: Date, reason: string) => prisma.followUpDelivery.updateMany({
    where: pending, data: { dueAt: retryAt, reason }
  });
  let reservationId: string | null = null;
  let submitted = false;
  let accepted = false;
  let attemptId: string | null = null;
  try {
    const automatic = followUp.delayMinutes != null;
    if (automatic && !item.original.followUpHtml) throw new UnsafeReplyThread();
    const { sender, job } = await currentTarget(item);
    const initial = await prisma.sendLedger.findFirst({
      where: { recipientJobId, kind: "INITIAL", messageId: item.originalMessageId },
      select: { senderProfileId: true, userId: true, threadId: true, sentAt: true }
    });
    if (initial && (initial.senderProfileId !== senderProfileId || initial.userId !== userId)) {
      throw new UnsafeReplyThread();
    }
    // Retry timestamps move. Always count elapsed days from the confirmed original.
    const sentAt = initial?.sentAt?.getTime();
    if (sentAt == null || !Number.isFinite(sentAt) ||
        (followUp.delayMinutes != null && !validDelay(followUp.delayMinutes))) {
      throw new UnsafeReplyThread();
    }
    const earliest = sentAt + (followUp.delayMinutes ?? MIN_FOLLOW_UP_DAYS * MINUTES_PER_DAY) * minute;
    // Include elapsed day ten so a queue wake a few seconds late still works.
    const expires = sentAt + (MAX_FOLLOW_UP_DAYS + 1) * MINUTES_PER_DAY * minute;
    if (Date.now() >= expires) throw new UnsafeReplyThread();
    if (Date.now() < earliest) {
      await defer(new Date(earliest), "WAITING");
      return;
    }
    const reservation = await reserveSendCapacity(scope);
    if (!reservation.allowed) {
      await defer(new Date(reservation.window.resetAt ?? Date.now() + minute), "DAILY_LIMIT");
      return;
    }
    reservationId = reservation.reservationId;
    const window = await consumeSendWindow(getSendWindowKey(scope));
    if (!window.allowed) {
      await defer(window.retryAt, "PACING");
      return;
    }
    const id = generateRfcMessageId(sender.fromEmail);
    const response = await sendEmail({
      sender, from: sender.fromEmail, to: job.email, subject: job.subject,
      html: automatic ? item.original.followUpHtml! : convertTemplateBody(body, "PLAIN_TEXT", "HTML"),
      reply: { messageId: job.originalMessageId, threadId: initial?.threadId },
      rfcMessageId: id,
      onSubmissionStart: async () => {
        // Gmail has checked the live conversation. Re-read local eligibility
        // after that network round trip and atomically fence off cancellation.
        const latest = await currentTarget(item);
        if (latest.sender.fromEmail !== sender.fromEmail || latest.sender.oauthRefreshToken !== sender.oauthRefreshToken ||
            latest.job.subject !== job.subject) throw new UnsafeReplyThread();
        const eligible = {
          campaignRunId: runId, providerMessageId: item.originalMessageId,
          repliedAt: null, replyCount: 0, inboundReplies: { none: {} },
          status: { in: ["SENT", "OPENED", "CLICKED"] },
          campaignRun: {
            status: { in: automatic ? [...finished, "RUNNING"] : [...finished] },
            campaign: {
              status: { in: automatic ? [...finished, "RUNNING", "SCHEDULED"] : [...finished] }, userId, senderProfileId,
              user: { suppressions: { none: { email: item.email } }, restrictedAt: null,
                launchesDisabled: false, apiAccessDisabled: false, deletedAt: null }
            }
          }
        } satisfies Prisma.RecipientJobWhereInput;
        const locked = await prisma.followUpDelivery.updateMany({
          where: { ...pending, original: eligible },
          data: { status: "SUBMITTING", attemptId: id, reason: null }
        });
        if (!locked.count) throw new UnsafeReplyThread();
        attemptId = id;
        await startGmailSubmission({ ...context, attemptId: id, reservationId: reservation.reservationId });
        reservationId = null;
        // The quota handoff itself involves Postgres and Redis. A late pause,
        // suppression or reply during that wait must still prevent the POST.
        const clear = await prisma.recipientJob.findFirst({
          where: { id: recipientJobId, ...eligible }, select: { id: true }
        });
        if (!clear || Date.now() >= expires) throw new UnsafeReplyThread();
        submitted = true;
      }
    });
    accepted = true;
    await settleGmailSubmission(id, "ACCEPTED");
    await recordSendOnLedger({ ...context, kind: "FOLLOW_UP", attemptId: id,
      messageId: response.data.id, threadId: response.data.threadId });
    await prisma.followUpDelivery.updateMany({
      where: { recipientJobId, attemptId: id }, data: { status: "SENT", messageId: response.data.id }
    });
  } catch (error) {
    if (accepted) throw error;
    const outcome = submitted ? gmailSubmissionFailureOutcome(error) : null;
    if (attemptId && !submitted && !reservationId) await settleGmailSubmission(attemptId, "EXCLUDED");
    if (submitted && attemptId && outcome) await settleGmailSubmission(attemptId, outcome);
    const classification = submitted ? classifyGmailSendError(error) : null;
    const dailyLimit = classification?.reason === "SENDING_LIMIT_EXCEEDED";
    if (outcome === "EXCLUDED" && (dailyLimit || classification?.reason === "RATE_LIMITED")) {
      // Gmail explicitly rejected the request before submission. Honor its
      // retry window for the rest of this sender's follow-ups as well.
      const retryAt = getGmailRetryAfterDate(error, (dailyLimit ? 24 : 1) * 60 * minute);
      await prisma.followUpDelivery.updateMany({
        where: { recipientJobId, attemptId, status: "SUBMITTING" },
        data: { status: "PENDING", dueAt: retryAt, attemptId: null, reason: "RATE_LIMIT" }
      });
      await prisma.followUpDelivery.updateMany({
        where: { followUp: { senderProfileId }, status: "PENDING", dueAt: { lt: retryAt } },
        data: { dueAt: retryAt, reason: "RATE_LIMIT" }
      });
      return;
    }
    const skip = error instanceof UnsafeReplyThread || error instanceof FollowUpError;
    const status: FollowUpStatus = skip ? "SKIPPED" : outcome === "UNCERTAIN" ? "UNCONFIRMED" : "FAILED";
    await prisma.followUpDelivery.updateMany({
      where: attemptId ? { recipientJobId, attemptId, status: "SUBMITTING" } : pending,
      data: { status, reason: classification?.reason ?? (skip ? "INELIGIBLE" : "CHECK_FAILED") }
    });
    if (classification?.recipientValidity === "INVALID") {
      await recordInvalidRecipientSuppression({
        userId, email: item.email, source: "gmail-follow-up-rejection",
        failureCategory: "HARD_BOUNCE_INVALID_RECIPIENT", enhancedStatusCode: getEnhancedStatusCodeFromError(error)
      });
    }
  } finally {
    if (reservationId) await releaseSendReservation(scope, reservationId);
  }
}

export async function processDueFollowUps(options: { runId?: string; deadline?: number } = {}) {
  const now = new Date();
  const deadline = options.deadline ?? Date.now() + 25_000;
  if (Date.now() >= deadline) return;
  await prisma.followUpDelivery.updateMany({
    where: { status: "SUBMITTING", runId: options.runId, updatedAt: { lt: new Date(now.getTime() - 5 * minute) } },
    data: { status: "UNCONFIRMED", reason: "INTERRUPTED" }
  });
  const due = await prisma.followUpDelivery.findMany({
    where: { status: "PENDING", runId: options.runId, dueAt: { lte: now },
      followUp: {
        scheduledFor: { lte: now },
        OR: [
          { delayMinutes: null, run: { status: { in: [...finished] }, campaign: { status: { in: [...finished] } } } },
          { delayMinutes: { not: null }, run: {
            status: { in: [...finished, "RUNNING"] },
            campaign: { status: { in: [...finished, "RUNNING", "SCHEDULED"] } }
          } }
        ]
      } },
    include: { original: { select: { followUpHtml: true } }, followUp: { select: { delayMinutes: true, userId: true, senderProfileId: true, body: true, run: { select: { campaignId: true } } } } },
    orderBy: [{ dueAt: "asc" }, { recipientJobId: "asc" }], take: 30
  });
  for (const item of due) {
    if (Date.now() >= deadline) break;
    await dispatch(item);
  }
}
