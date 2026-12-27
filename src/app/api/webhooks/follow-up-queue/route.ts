import { handleCallback } from "@vercel/queue";
import { followUpTopic } from "@/services/follow-up-wakeup";
import { advanceFollowUpRun } from "@/services/follow-up-run";

export const maxDuration = 60;

const callback = handleCallback<{ runId: string }>(async (message, metadata) => {
  if (metadata.topicName !== followUpTopic || typeof message?.runId !== "string" || !message.runId) return;
  await advanceFollowUpRun(message.runId, metadata.messageId);
});

export async function POST(request: Request) {
  if (!process.env.VERCEL_DEPLOYMENT_ID) return new Response(null, { status: 404 });
  return callback(request);
}
