import { send } from "@vercel/queue";

export const followUpTopic = "sendloom-follow-ups";

// Queues pin callbacks to the publishing deployment, including previews.
// Keep only a run ID on the queue. Postgres owns eligibility and deadlines.
export async function publishWake(runId: string, earliest: Date, key: string) {
  const delay = Math.ceil((earliest.getTime() - Date.now()) / 1000);
  await send(
    followUpTopic,
    { runId },
    {
      delaySeconds: Math.min(6 * 86400, Math.max(1, delay)),
      retentionSeconds: 7 * 86400,
      idempotencyKey: runId + "-" + key
    }
  );
}

export async function startWake(runId: string, at: Date, key = "start") {
  if (process.env.VERCEL_ENV !== "preview" && process.env.VERCEL_ENV !== "production") return;
  // Reuse the same key if the broker accepted a request but the response was
  // lost. Never fail an already committed launch and invite a second submit.
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      await publishWake(runId, at, key);
      return;
    } catch (error) {
      if (attempt) {
        console.error("[follow-up] Queue unavailable, relying on scheduler", runId, error instanceof Error ? error.name : "unknown");
      }
    }
  }
}
