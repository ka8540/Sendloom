import { startWake } from "@/services/follow-up-wakeup";
import type { Prisma, RecipientJob } from "@prisma/client";
import { prisma } from "@/lib/db";
import { env } from "@/lib/env";
import { followUpWindow, validFollowUpClock } from "@/lib/follow-up-clock";
import { validDelay } from "@/lib/follow-up-delay";
import {
  extractTemplateVariables,
  renderTemplateContent,
  templateContentToPlainText,
  type TemplateFormat
} from "@/lib/templates";
import { getUnresolvedTemplateVariables } from "@/lib/validation";
import type { MergeVariables } from "@/lib/types";
import { senderHasBounceReadScope } from "@/services/bounces";
import { FollowUpError } from "@/services/follow-ups";

export type FollowUpChoice = { templateId: string; delayMinutes: number; sendTime?: string; timeZone?: string };
export type FollowUpSnapshot = FollowUpChoice & { name: string; format: TemplateFormat; body: string };

export async function snapshotFollowUp(
  tx: Prisma.TransactionClient,
  userId: string,
  sender: { oauthScope: string | null },
  choice: FollowUpChoice
): Promise<FollowUpSnapshot> {
  if (!validFollowUpClock(choice)) {
    throw new FollowUpError("Choose a valid follow-up time and time zone.", 400);
  }
  if (!validDelay(choice.delayMinutes) || choice.delayMinutes < env.FOLLOW_UP_MIN_DELAY_MINUTES) {
    throw new FollowUpError(
      "Choose a follow-up delay of 1 to 10 whole days that meets the minimum wait.",
      400
    );
  }
  if (!senderHasBounceReadScope(sender))
    throw new FollowUpError("Reconnect Gmail to check for replies before enabling follow-ups.", 400);
  const template = await tx.template.findFirst({ where: { id: choice.templateId, userId } });
  if (!template?.htmlBody.trim())
    throw new FollowUpError("Choose a saved follow-up template with a message.", 400);
  const format = template.format === "JSON" || template.format === "PLAIN_TEXT" ? template.format : "HTML";
  return { ...choice, name: template.name, format, body: template.htmlBody };
}

export function renderFollowUp(template: FollowUpSnapshot, payload: MergeVariables) {
  const missing = getUnresolvedTemplateVariables(extractTemplateVariables(template.body), payload);
  if (missing.length) return null;
  return renderTemplateContent(template.format, template.body, payload);
}

// A unique plan is created before any originals. Rebuilding jobs on a later
// scheduler pass must never replace the plan or reset existing deliveries.
export async function prepareFollowUp(
  runId: string,
  userId: string,
  senderProfileId: string,
  template: FollowUpSnapshot,
  tx?: Prisma.TransactionClient
) {
  const created = await (tx ?? prisma).sequenceFollowUp.createMany({
    data: [
      {
        runId,
        userId,
        senderProfileId,
        templateName: template.name,
        delayMinutes: template.delayMinutes,
        sendTime: template.sendTime,
        timeZone: template.timeZone,
        body: templateContentToPlainText(template.format, template.body),
        scheduledFor: new Date()
      }
    ],
    skipDuplicates: true
  });
  if (!tx && created.count) await startWake(runId, new Date(Date.now() + 60_000));
}

// Called in the transaction that confirms the original. A failed or unconfirmed
// original cannot start a timer. Each successful recipient has its own clock.
export async function queueConfirmedReply(
  tx: Prisma.TransactionClient,
  job: RecipientJob,
  messageId: string,
  sentAt: Date
) {
  const runId = job.campaignRunId;
  const plan = await tx.sequenceFollowUp.findUnique({ where: { runId }, select: { delayMinutes: true, sendTime: true, timeZone: true } });
  if (!plan?.delayMinutes) return;
  const window = followUpWindow(sentAt.getTime(), plan, env.FOLLOW_UP_MIN_DELAY_MINUTES);
  if (!window) return;
  const dueAt = new Date(window.earliest);
  await tx.followUpDelivery.createMany({
    data: [
      {
        runId,
        recipientJobId: job.id,
        originalMessageId: messageId,
        email: job.recipientEmail.trim().toLowerCase(),
        dueAt,
        ...(job.followUpHtml === "" ? { status: "SKIPPED" as const, reason: "UNRESOLVED_TEMPLATE_VARIABLE" } : {})
      }
    ],
    skipDuplicates: true
  });
}
