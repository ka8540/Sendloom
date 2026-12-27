import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiUser } from "@/lib/api-auth";
import { prisma } from "@/lib/db";
import { createRateLimitResponse, rateLimit } from "@/lib/rate-limit";
import { processDueFollowUps } from "@/services/follow-up-delivery";
import { followUpSummary } from "@/services/follow-ups";

export const maxDuration = 60;

const input = z.object({ runId: z.string().trim().min(1).max(128) }).strict();

// A foreground preview can wake its own existing queue. Never create a plan,
// take recipient data from the browser, or invoke the global campaign cron.
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  if (process.env.VERCEL_ENV !== "preview") {
    return NextResponse.json({ error: "Unavailable outside preview." }, { status: 404 });
  }
  const auth = await requireApiUser("campaignLaunch");
  if (!auth.user) return auth.response;
  const host = request.headers.get("host") ?? new URL(request.url).host;
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json" ||
      request.headers.get("origin") !== "https://" + host) {
    return NextResponse.json({ error: "Use the preview sequence page." }, { status: 403 });
  }
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid run." }, { status: 400 });
  const { id: campaignId } = await context.params;
  const { runId } = parsed.data;
  const userId = auth.user.id;
  const limit = await rateLimit({ key: "preview-follow-ups:" + userId, limit: 20, windowSeconds: 60 });
  if (!limit.allowed) return createRateLimitResponse(limit.retryAfterSeconds);

  try {
    const plan = await prisma.sequenceFollowUp.findFirst({
      where: { runId, userId, run: { campaignId, campaign: { userId } } },
      select: { scheduledFor: true }
    });
    if (!plan) return NextResponse.json({ error: "Follow-up unavailable." }, { status: 404 });
    if (plan.scheduledFor.getTime() <= Date.now()) {
      await processDueFollowUps({ runId });
    }
    return NextResponse.json(await followUpSummary({ userId, campaignId, runId }),
      { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return NextResponse.json({ error: "Preview delivery interrupted. Check the current counts before resuming." },
      { status: 500 });
  }
}
