import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";
import { env } from "@/lib/env";

export type OptOutTarget = {
  userId: string;
  campaignId: string;
  email: string;
  kind: "INITIAL" | "FOLLOW_UP";
};

// Keep addresses out of URLs. Separate this capability from session and tracking
// tokens, and keep it usable after the source sequence has been deleted.
function key() {
  return createHmac("sha256", env.TRACKING_SECRET ?? env.SESSION_SECRET)
    .update("sendloom/outreach-unsubscribe/v1").digest();
}

// These URLs are also generated in background jobs without a request host.
// Prefer the branch alias so links keep working across preview redeployments.
function unsubscribeOrigin() {
  if (process.env.VERCEL_ENV === "preview") {
    const host = process.env.VERCEL_BRANCH_URL || process.env.VERCEL_URL;
    if (host) return new URL("https://" + host).origin;
  }

  const base = new URL(env.APP_BASE_URL);
  if (base.hostname === "sendloom.net" || base.hostname === "www.sendloom.net") {
    if (process.env.VERCEL_ENV === "preview") {
      throw new Error("Set a preview origin for sequence unsubscribe links.");
    }
    // The apex returns 307. RFC 8058 requires a direct POST without redirects.
    base.hostname = "www.sendloom.net";
  }
  return base.origin;
}

export function unsubscribeUrl(target: OptOutTarget) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), nonce);
  const body = Buffer.concat([cipher.update(JSON.stringify(target)), cipher.final()]);
  const token = Buffer.concat([nonce, cipher.getAuthTag(), body]).toString("base64url");
  const url = new URL("/unsubscribe/u1_" + token, unsubscribeOrigin());
  if (url.protocol !== "https:" && process.env.NODE_ENV === "production") {
    throw new Error("Production unsubscribe links require HTTPS.");
  }
  return url.href;
}

export function readUnsubscribeToken(token: string): OptOutTarget | null {
  if (!/^u1_[A-Za-z0-9_-]{40,2048}$/.test(token)) return null;
  const bytes = Buffer.from(token.slice(3), "base64url");
  try {
    const decipher = createDecipheriv("aes-256-gcm", key(), bytes.subarray(0, 12));
    decipher.setAuthTag(bytes.subarray(12, 28));
    const text = Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]);
    return JSON.parse(text.toString("utf8")) as OptOutTarget;
  } catch {
    return null;
  }
}

export function withUnsubscribeFooter(html: string, url: string) {
  const footer = '<p style="margin:24px 0 0;font:13px/1.5 Arial,sans-serif;color:#64748b">' +
    'Prefer not to receive these emails? <a style="color:#127653;text-decoration:underline" href="' +
    url + '">Unsubscribe</a></p>';
  const end = html.search(/<\/body\s*>|<\/html\s*>/i);
  return end < 0 ? html + footer : html.slice(0, end) + footer + html.slice(end);
}
