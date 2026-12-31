import { beforeEach, expect, it, vi } from "vitest";
import { signTrackingToken } from "@/lib/tracking";
import { unsubscribeUrl } from "@/lib/outreach-unsubscribe";
import { GET, POST } from "./route";

const tx = vi.hoisted(() => ({
  user: { findFirst: vi.fn() },
  suppression: { createMany: vi.fn(), updateMany: vi.fn() },
  followUpDelivery: { updateMany: vi.fn() },
  recipientJob: { findUnique: vi.fn() }
}));
vi.mock("@/lib/db", () => ({ prisma: { ...tx, $transaction: (cb: (db: typeof tx) => unknown) => cb(tx) } }));
vi.mock("@/lib/env", () => ({ env: { APP_BASE_URL: "https://example.org", TRACKING_SECRET: "test-only" } }));

const target = { userId: "owner", campaignId: "source", email: "Person@Example.org", kind: "FOLLOW_UP" } as const;
const url = unsubscribeUrl(target);
const token = url.split("/").pop()!;
const context = (value = token) => ({ params: Promise.resolve({ token: value }) });
const post = (body: BodyInit, value = token) => POST(new Request(url, { method: "POST", body }), context(value));
const oneClick = new URLSearchParams({ "List-Unsubscribe": "One-Click" });

beforeEach(() => {
  vi.clearAllMocks();
  tx.user.findFirst.mockResolvedValue({ id: target.userId });
});

it("keeps addresses out of URLs and GET previews leave consent unchanged", async () => {
  expect(url).not.toContain(target.email);
  expect(unsubscribeUrl(target)).not.toEqual(url);
  const response = await GET(new Request(url), context());
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(response.headers.get("referrer-policy")).toBe("no-referrer");
  expect(response.headers.get("content-security-policy")).toContain("img-src 'self'");
  const page = await response.text();
  expect(page).toContain('method="post"');
  expect(page).toContain('src="/img/sendloom-farewell.webp"');
  expect(page).not.toContain(target.email);
  expect(page).not.toContain(token);
  expect(page).not.toContain("<script");
  expect(tx.user.findFirst).not.toHaveBeenCalled();
});

it("shows a receipt after browser confirmation and keeps one-click responses plain", async () => {
  const receipt = await post(new URLSearchParams({ confirm: "unsubscribe" }));
  expect(receipt.headers.get("content-type")).toContain("text/html");
  const html = await receipt.text();
  expect(html).toContain("You’re unsubscribed");
  expect(html).not.toContain("<form");
  const mailbox = await post(oneClick);
  expect(mailbox.headers.get("content-type")).toContain("text/plain");
  expect(await mailbox.text()).not.toContain("<html");
});

it("accepts mailbox POSTs and browser confirmations, preserving the first attribution", async () => {
  const multipart = new FormData();
  multipart.set("List-Unsubscribe", "One-Click");
  for (const body of [oneClick, multipart, new URLSearchParams({ confirm: "unsubscribe" })]) {
    expect((await post(body)).status).toBe(200);
  }
  const where = { userId: target.userId, email: "person@example.org" };
  expect(tx.suppression.createMany).toHaveBeenCalledWith({
    data: [expect.objectContaining({ ...where, reason: "UNSUBSCRIBED" })], skipDuplicates: true
  });
  expect(tx.suppression.updateMany).toHaveBeenCalledWith({
    where: { ...where, optedOutAt: null },
    data: expect.objectContaining({ optedOutAt: expect.any(Date), optOutKind: target.kind, optOutCampaignId: target.campaignId })
  });
  expect(tx.followUpDelivery.updateMany).toHaveBeenCalledWith({
    where: { followUp: { userId: where.userId }, email: { equals: where.email, mode: "insensitive" }, status: "PENDING" },
    data: { status: "SKIPPED", reason: "UNSUBSCRIBED" }
  });
});

it("rejects tampering, invalid forms, other token types and deleted owners without writing", async () => {
  expect((await post(oneClick, token.slice(0, 5) + "abcde" + token.slice(10))).status).toBe(400);
  expect((await post(new URLSearchParams({ confirm: "no" }))).status).toBe(400);
  expect((await post(oneClick, signTrackingToken({ type: "open", jobId: "job", email: target.email }))).status).toBe(400);
  tx.user.findFirst.mockResolvedValueOnce(null);
  expect((await post(oneClick)).status).toBe(400);
  expect(tx.suppression.createMany).not.toHaveBeenCalled();
  expect(tx.followUpDelivery.updateMany).not.toHaveBeenCalled();
});

it("requires a matching legacy job and leaves its message type unknown", async () => {
  const legacy = signTrackingToken({ type: "unsubscribe", jobId: "job", email: target.email });
  const campaignRun = { campaignId: target.campaignId, campaign: { userId: target.userId } };
  tx.recipientJob.findUnique.mockResolvedValueOnce({ recipientEmail: "other@example.org", campaignRun })
    .mockResolvedValueOnce({ recipientEmail: target.email, campaignRun });
  expect((await post(oneClick, legacy)).status).toBe(400);
  expect((await post(oneClick, legacy)).status).toBe(200);
  expect(tx.suppression.updateMany).toHaveBeenCalledWith(expect.objectContaining({
    data: expect.objectContaining({ optOutKind: null })
  }));
});
