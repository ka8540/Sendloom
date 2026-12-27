import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "./route";

const m = vi.hoisted(() => ({
  auth: vi.fn(), limit: vi.fn(), plan: vi.fn(), work: vi.fn(), summary: vi.fn()
}));
vi.mock("@/lib/api-auth", () => ({ requireApiUser: m.auth }));
vi.mock("@/lib/db", () => ({ prisma: { sequenceFollowUp: { findFirst: m.plan } } }));
vi.mock("@/lib/rate-limit", () => ({
  rateLimit: m.limit, createRateLimitResponse: () => new Response(null, { status: 429 })
}));
vi.mock("@/services/follow-up-delivery", () => ({ processDueFollowUps: m.work }));
vi.mock("@/services/follow-ups", () => ({ followUpSummary: m.summary }));

const origin = "https://preview.example.org";
function tick(body: unknown = { runId: "run" }, source = origin) {
  return POST(new Request(origin + "/api/campaigns/sequence/follow-up/preview", {
    method: "POST", headers: { "Content-Type": "application/json", Origin: source },
    body: JSON.stringify(body)
  }), { params: Promise.resolve({ id: "sequence" }) });
}

describe("preview follow-up delivery", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv("VERCEL_ENV", "preview");
    m.auth.mockResolvedValue({ user: { id: "owner" } });
    m.limit.mockResolvedValue({ allowed: true });
    m.plan.mockResolvedValue({ scheduledFor: new Date(0) });
    m.summary.mockResolvedValue({ scheduled: true, pending: 0, sent: 4 });
  });
  afterEach(() => { vi.unstubAllEnvs(); });

  it.each(["production", "development", undefined])("disables preview sends in %s", async env => {
    vi.stubEnv("VERCEL_ENV", env);
    expect((await tick()).status).toBe(404);
    expect(m.work).not.toHaveBeenCalled();
  });

  it("requires launch rights, same origin and a rate-limited request", async () => {
    m.auth.mockResolvedValueOnce({ response: new Response(null, { status: 403 }) });
    expect((await tick()).status).toBe(403);
    expect(m.auth).toHaveBeenCalledWith("campaignLaunch");
    expect((await tick(undefined, "https://elsewhere.example.org")).status).toBe(403);
    m.limit.mockResolvedValueOnce({ allowed: false });
    expect((await tick()).status).toBe(429);
    expect(m.plan).not.toHaveBeenCalled();
    expect(m.work).not.toHaveBeenCalled();
  });

  it.each([{}, { runId: " " }, { runId: "run", force: true }, { runId: "run", to: "x@example.org" }])(
    "rejects missing identifiers and attempted overrides", async body => {
      expect((await tick(body)).status).toBe(400);
      expect(m.work).not.toHaveBeenCalled();
    }
  );

  it("will not process a different owner's or campaign's plan", async () => {
    m.plan.mockResolvedValueOnce(null);
    expect((await tick()).status).toBe(404);
    expect(m.plan.mock.calls[0][0].where).toEqual({
      runId: "run", userId: "owner", run: { campaignId: "sequence", campaign: { userId: "owner" } }
    });
    expect(m.work).not.toHaveBeenCalled();
    expect(m.summary).not.toHaveBeenCalled();
  });

  it("keeps a future plan waiting, then wakes only its own run", async () => {
    m.plan.mockResolvedValueOnce({ scheduledFor: new Date(Date.now() + 60000) });
    expect((await tick()).status).toBe(200);
    expect(m.work).not.toHaveBeenCalled();
    const result = await tick();
    expect(m.work).toHaveBeenCalledExactlyOnceWith({ runId: "run" });
    expect(m.summary).toHaveBeenLastCalledWith({ userId: "owner", campaignId: "sequence", runId: "run" });
    expect(await result.json()).toEqual({ scheduled: true, sent: 4, pending: 0 });
    expect(result.headers.get("cache-control")).toContain("no-store");
  });

  it("reports an interruption without retrying the worker in the request", async () => {
    m.work.mockRejectedValueOnce(new Error("internal detail"));
    const result = await tick();
    expect(result.status).toBe(500);
    expect(await result.text()).not.toContain("internal detail");
    expect(m.work).toHaveBeenCalledTimes(1);
  });
});
