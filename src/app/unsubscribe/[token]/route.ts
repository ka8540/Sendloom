import { prisma } from "@/lib/db";
import { readUnsubscribeToken } from "@/lib/outreach-unsubscribe";
import { InvalidTrackingTokenError, verifyTrackingToken } from "@/lib/tracking";
import { recordOutreachOptOut } from "@/services/suppressions";

type Context = { params: Promise<{ token: string }> };

async function resolveTarget(token: string) {
  if (token.startsWith("u1_")) return readUnsubscribeToken(token);
  // Honor unexpired legacy links without guessing which message was clicked.
  try {
    const claims = verifyTrackingToken(token, "unsubscribe");
    const job = await prisma.recipientJob.findUnique({
      where: { id: claims.jobId },
      select: { recipientEmail: true, campaignRun: { select: {
        campaignId: true, campaign: { select: { userId: true } }
      } } }
    });
    const userId = job?.campaignRun.campaign.userId;
    if (!job || !userId || job.recipientEmail.trim().toLowerCase() !== claims.email.trim().toLowerCase()) return null;
    return { userId, campaignId: job.campaignRun.campaignId, email: claims.email, kind: null };
  } catch (error) {
    if (error instanceof InvalidTrackingTokenError) return null;
    throw error;
  }
}

const headers = {
  "Cache-Control": "no-store",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow",
  "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'"
};

function invalid() {
  return new Response("Invalid or expired unsubscribe link.", { status: 400, headers });
}

// Link scanners and previews fetch GET/HEAD. Only an explicit POST changes consent.
export async function GET(_: Request, { params }: Context) {
  if (!await resolveTarget((await params).token)) return invalid();
  return new Response(`<!doctype html><html lang="en"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Unsubscribe · Sendloom</title>
    <style>body{font:17px/1.55 system-ui;max-width:28rem;margin:14vh auto;padding:1.5rem;color-scheme:light dark}
    button{font:inherit;color:white;background:#127653;border:0;border-radius:10px;padding:.65rem 1.25rem;cursor:pointer}</style>
    <h1>Stop these emails?</h1><p>This stops future outreach and follow-ups from this Sendloom workspace.</p>
    <form method="post"><button name="confirm" value="unsubscribe">Unsubscribe</button></form></html>`,
    { headers: { ...headers, "Content-Type": "text/html; charset=utf-8" } });
}

export async function POST(request: Request, { params }: Context) {
  const target = await resolveTarget((await params).token);
  if (!target) return invalid();
  const form = await request.formData().catch(() => null);
  if (form?.get("List-Unsubscribe") !== "One-Click" && form?.get("confirm") !== "unsubscribe") {
    return new Response("Invalid unsubscribe request.", { status: 400, headers });
  }
  if (!await recordOutreachOptOut(target)) return invalid();
  return new Response("You’re unsubscribed. You won’t receive any more outreach or follow-ups from this workspace.", { headers });
}
