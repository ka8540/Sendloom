import { prisma } from "@/lib/db";
import { processCampaignRun } from "@/services/campaigns";
import { claimDueRunOrWait, promoteWaitingSequencesForUser } from "@/services/sequence-limits";
import { processDueFollowUps } from "@/services/follow-up-delivery";
import { publishWake } from "@/services/follow-up-wakeup";

export async function advanceFollowUpRun(runId: string, messageId: string) {
  const start = Date.now();
  const run = await prisma.campaignRun.findUnique({
    where: { id: runId },
    select: {
      status: true,
      executionSlotClaimedAt: true,
      scheduledFor: true,
      campaign: {
        select: {
          userId: true,
          status: true,
          templateSnapshot: true,
          senderProfile: { select: { oauthRefreshToken: true } }
        }
      }
    }
  });
  if (!run?.campaign.userId || run.status === "CANCELLED" || run.campaign.status === "CANCELLED") return;
  const snapshot = run.campaign.templateSnapshot as { followUp?: unknown } | null;
  if (!snapshot?.followUp) return;
  const wake = (at: Date) => publishWake(runId, at, messageId);
  if (run.status === "PAUSED" || run.campaign.status === "PAUSED") return;
  if (run.status === "WAITING_FOR_SLOT") {
    await promoteWaitingSequencesForUser(run.campaign.userId);
    return wake(new Date(start + 60_000));
  }
  if (run.scheduledFor && run.scheduledFor.getTime() > start) return wake(run.scheduledFor);

  // A scheduled preview may have no external campaign cron. Advance only
  // this due run through the existing slot gate, lock and original sender.
  if (
    ["QUEUED", "RUNNING"].includes(run.status) &&
    ["RUNNING", "SCHEDULED"].includes(run.campaign.status) &&
    run.campaign.senderProfile.oauthRefreshToken
  ) {
    if (!run.executionSlotClaimedAt) {
      const result = await claimDueRunOrWait(runId, run.campaign.userId, new Date());
      if (result !== "claimed") return wake(new Date(start + 60_000));
    }
    await processCampaignRun(runId, { maxDurationMs: 15_000 });
  }
  await processDueFollowUps({ runId, deadline: start + 35_000 });

  const [next, current] = await Promise.all([
    prisma.followUpDelivery.findFirst({
      where: { runId, status: { in: ["PENDING", "SUBMITTING"] } },
      orderBy: { dueAt: "asc" },
      select: { dueAt: true, status: true }
    }),
    prisma.campaignRun.findUnique({ where: { id: runId }, select: { status: true } })
  ]);
  if (!current || ["CANCELLED", "PAUSED", "WAITING_FOR_SLOT"].includes(current.status)) return;
  const active = ["QUEUED", "RUNNING"].includes(current.status);
  if (!active && !next) return;
  const now = Date.now();
  const due = next?.status === "PENDING" ? next.dueAt.getTime() : now + 60_000;
  // Re-arm once per callback. Long waits are split across queue retention windows.
  await wake(new Date(Math.max(now + 5000, active ? Math.min(due, now + 60_000) : due)));
}
