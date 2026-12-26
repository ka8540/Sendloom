import { after, NextResponse } from "next/server";
import { requireApiUser } from "@/lib/api-auth";
import { recordAuditEvent } from "@/lib/audit";
import { createRateLimitResponse, rateLimit } from "@/lib/rate-limit";
import { processDueFollowUps } from "@/services/follow-up-delivery";
import { cancelFollowUp, followUpInput, FollowUpError, followUpSummary, scheduleFollowUp } from "@/services/follow-ups";

export const maxDuration = 60;
type Context = { params: Promise<{ id: string }> };

function failure(error: unknown) {
  return error instanceof FollowUpError
    ? NextResponse.json({ error: error.message }, { status: error.status })
    : NextResponse.json({ error: "Couldn’t load the follow-up. Refresh before trying again." }, { status: 500 });
}

export async function GET(request: Request, context: Context) {
  const auth = await requireApiUser();
  if ("response" in auth) return auth.response;
  const { id } = await context.params;
  const runId = new URL(request.url).searchParams.get("runId") ?? "";
  try {
    return NextResponse.json(await followUpSummary({ campaignId: id, userId: auth.user.id, runId }),
      { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request: Request, context: Context) {
  const auth = await requireApiUser("campaignLaunch");
  if ("response" in auth) return auth.response;
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") {
    return failure(new FollowUpError("A JSON request is required.", 415));
  }
  const limit = await rateLimit({ key: "follow-ups:" + auth.user.id, limit: 10, windowSeconds: 60 });
  if (!limit.allowed) return createRateLimitResponse(limit.retryAfterSeconds);
  const { id } = await context.params;
  const parsed = followUpInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return failure(new FollowUpError("Check your message and send time.", 400));
  const { runId } = parsed.data;
  try {
    const result = await scheduleFollowUp({ campaignId: id, userId: auth.user.id, runId }, parsed.data);
    if (result.scheduledFor.getTime() <= Date.now()) {
      after(async () => {
        try {
          await processDueFollowUps({ runId });
        } catch {
          console.error("Follow-up processing was interrupted.");
        }
      });
    }
    await recordAuditEvent({
      actor: { id: auth.user.id, email: auth.user.email }, action: "follow_up.scheduled", category: "FOLLOW_UP",
      target: { type: "sequence", id }, message: "Sequence follow-up scheduled.",
      metadata: { runId, count: result.count, scheduledFor: result.scheduledFor.toISOString() }, request
    });
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return failure(error);
  }
}

export async function DELETE(request: Request, context: Context) {
  const auth = await requireApiUser();
  if ("response" in auth) return auth.response;
  const { id } = await context.params;
  const runId = new URL(request.url).searchParams.get("runId") ?? "";
  const result = await cancelFollowUp({ campaignId: id, userId: auth.user.id, runId });
  if (!result.count) return failure(new FollowUpError("No pending follow-ups to cancel."));
  await recordAuditEvent({
    actor: { id: auth.user.id, email: auth.user.email }, action: "follow_up.cancelled", category: "FOLLOW_UP",
    target: { type: "sequence", id }, message: "Pending follow-ups cancelled.",
    metadata: { runId, count: result.count }, request
  });
  return NextResponse.json(result);
}
