import { MINUTES_PER_DAY, MIN_FOLLOW_UP_DAYS, validDelay } from "@/lib/follow-up-delay";
import { Prisma, type RecipientJob } from "@prisma/client";
import { z } from "zod";

import { prisma } from "@/lib/db";
import { env } from "@/lib/env";
import { classifyRecipientOverviewDisposition } from "@/lib/recipient-overview-disposition";
import { senderHasBounceReadScope } from "@/services/bounces";

export type FollowUpKey = { campaignId: string; userId: string; runId: string };

export const followUpInput = z.object({
  runId: z.string().min(1),
  body: z.string().trim().min(1).max(5000),
  delayDays: z.number().int().refine(days => validDelay(days * MINUTES_PER_DAY))
}).strict();

export class FollowUpError extends Error {
  constructor(message: string, readonly status = 409) {
    super(message);
  }
}

export function followUpTime(days: number, now = new Date(), minimumMinutes = env.FOLLOW_UP_MIN_DELAY_MINUTES) {
  const minutes = days * MINUTES_PER_DAY;
  if (!validDelay(minutes) || minutes < minimumMinutes) {
    throw new FollowUpError("Choose a follow-up delay of 1 to 10 whole days that meets the minimum wait.", 400);
  }
  return new Date(now.getTime() + minutes * 60000);
}

type Candidate = Pick<RecipientJob, "status" | "lastError" | "metadata" | "providerMessageId" |
  "replyCount" | "repliedAt" | "recipientEmail">;

export function canFollowUp(job: Candidate) {
  const evidence = job.metadata as Record<string, unknown> | null;
  return Boolean(job.providerMessageId?.trim()) && !job.repliedAt && job.replyCount === 0 &&
    !job.lastError && !evidence?.dsnAction && !evidence?.failureCode && !evidence?.failureCategory &&
    !evidence?.submissionStartedAt && !evidence?.deliveryClassification &&
    z.string().email().safeParse(job.recipientEmail).success &&
    classifyRecipientOverviewDisposition(job) === "SENT";
}

export const finished = ["COMPLETED", "FAILED"] as const;
const normalize = (email: string) => email.trim().toLowerCase();

// Reuse the same guards for preview, queue creation and final dispatch. No client
// supplied addresses, subjects, sender IDs or message IDs enter the audience.
export async function followUpAudience(key: FollowUpKey, jobId?: string, automatic = false) {
  const { campaignId, userId, runId } = key;
  const campaign = await prisma.campaign.findFirst({
    where: { id: campaignId, userId },
    select: {
      status: true,
      user: { select: {
        deletedAt: true, restrictedAt: true, eligibilityBlockedAt: true, apiAccessDisabled: true,
        launchesDisabled: true, adultVerifiedAt: true, termsAcceptedAt: true,
        privacyAcceptedAt: true, antiAbuseAcceptedAt: true
      } },
      senderProfile: { select: {
        id: true, userId: true, fromEmail: true, provider: true, oauthRefreshToken: true, oauthScope: true
      } },
      runs: { ...(automatic ? { where: { id: runId } } : {}), orderBy: { createdAt: "desc" }, take: 1, select: { id: true, status: true } }
    }
  });
  const run = campaign?.runs[0];
  if (!campaign || run?.id !== runId) throw new FollowUpError("This run is no longer available.", 404);
  const validRun = finished.some(s => s === run.status) || (automatic && run.status === "RUNNING");
  const validCampaign = finished.some(s => s === campaign.status) ||
    (automatic && (campaign.status === "RUNNING" || campaign.status === "SCHEDULED"));
  if (!validRun || !validCampaign) {
    throw new FollowUpError("Follow-ups are available after the sequence finishes.");
  }
  const { user, senderProfile: sender } = campaign;
  if (!user || user.deletedAt || user.restrictedAt || user.eligibilityBlockedAt || user.apiAccessDisabled ||
      user.launchesDisabled || !user.adultVerifiedAt || !user.termsAcceptedAt || !user.privacyAcceptedAt || !user.antiAbuseAcceptedAt) {
    throw new FollowUpError("This account cannot send follow-ups.", 403);
  }
  if (sender.userId !== userId || sender.provider !== "google_oauth" || !sender.oauthRefreshToken ||
      !senderHasBounceReadScope(sender)) {
    throw new FollowUpError("Reconnect the original Gmail account to check for replies.");
  }
  const jobs = await prisma.recipientJob.findMany({
    where: { campaignRunId: runId, id: jobId, status: { in: ["SENT", "OPENED", "CLICKED"] },
      providerMessageId: { not: null }, replyCount: 0, repliedAt: null, inboundReplies: { none: {} } },
    select: { id: true, status: true, subject: true, recipientEmail: true, providerMessageId: true,
      lastError: true, metadata: true, repliedAt: true, replyCount: true }
  });
  const emails = jobs.map(j => normalize(j.recipientEmail));
  const [suppressed, replies] = await Promise.all([
    prisma.suppression.findMany({ where: { userId, email: { in: emails } }, select: { email: true } }),
    prisma.recipientJob.findMany({
      where: { campaignRun: { campaignId }, recipientEmail: { in: emails, mode: "insensitive" },
        OR: [{ replyCount: { gt: 0 } }, { repliedAt: { not: null } }, { inboundReplies: { some: {} } }] },
      select: { recipientEmail: true }
    })
  ]);
  const blocked = new Set([...suppressed.map(s => normalize(s.email)), ...replies.map(r => normalize(r.recipientEmail))]);
  const audience = jobs.flatMap(job => {
    const email = normalize(job.recipientEmail);
    if (blocked.has(email) || !canFollowUp(job) || !job.providerMessageId) return [];
    blocked.add(email);
    return [{ email, recipientJobId: job.id, originalMessageId: job.providerMessageId, subject: job.subject }];
  });
  return { sender, audience };
}

export async function scheduleFollowUp(key: FollowUpKey, input: z.infer<typeof followUpInput>) {
  const { sender, audience } = await followUpAudience(key);
  if (!audience.length) throw new FollowUpError("No eligible recipients remain.");
  const scheduledFor = followUpTime(input.delayDays);
  try {
    await prisma.sequenceFollowUp.create({
      data: {
        runId: key.runId, userId: key.userId, senderProfileId: sender.id, body: input.body, scheduledFor,
        deliveries: { createMany: { data: audience.map(({ email, recipientJobId, originalMessageId }) =>
          ({ email, recipientJobId, originalMessageId, dueAt: scheduledFor })) } }
      }
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new FollowUpError("This run already has a follow-up.");
    }
    throw error;
  }
  return { scheduledFor, count: audience.length };
}

export async function followUpSummary(key: FollowUpKey) {
  const plan = await prisma.sequenceFollowUp.findFirst({
    where: { runId: key.runId, userId: key.userId, run: { campaignId: key.campaignId, campaign: { userId: key.userId } } },
    select: { scheduledFor: true, body: true, delayMinutes: true, sendTime: true, timeZone: true, templateName: true }
  });
  if (!plan) {
    const { audience, sender } = await followUpAudience(key);
    return { scheduled: false as const, count: audience.length, from: sender.fromEmail, minimum: Math.max(MIN_FOLLOW_UP_DAYS * MINUTES_PER_DAY, env.FOLLOW_UP_MIN_DELAY_MINUTES) };
  }
  const groups = await prisma.followUpDelivery.groupBy({
    by: ["status"], where: { runId: key.runId }, _count: true, _max: { updatedAt: true }, _min: { dueAt: true }
  });
  const count = (status: typeof groups[number]["status"]) => groups.find(group => group.status === status)?._count ?? 0;
  return { scheduled: true as const, body: plan.body.replace(/\s+/g, " ").slice(0, 500),
    delayMinutes: plan.delayMinutes, sendTime: plan.sendTime, timeZone: plan.timeZone, templateName: plan.templateName,
    lastSent: groups.find(group => group.status === "SENT")?._max.updatedAt?.toISOString(),
    nextDue: groups.find(group => group.status === "PENDING")?._min.dueAt?.toISOString(), scheduledFor: plan.scheduledFor.toISOString(),
    sent: count("SENT"), skipped: count("SKIPPED"), pending: count("PENDING"), sending: count("SUBMITTING"),
    failed: count("FAILED"), unconfirmed: count("UNCONFIRMED"), cancelled: count("CANCELLED") };
}

export type FollowUpSummary = Awaited<ReturnType<typeof followUpSummary>>;

export async function cancelFollowUp(key: FollowUpKey) {
  return prisma.followUpDelivery.updateMany({
    where: { runId: key.runId, status: "PENDING", followUp: { userId: key.userId,
      run: { campaignId: key.campaignId, campaign: { userId: key.userId } } } },
    data: { status: "CANCELLED" }
  });
}
