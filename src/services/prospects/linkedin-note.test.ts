import { beforeEach, describe, it, expect, vi } from "vitest";
import { getLinkedInNote } from "./linkedin-note";

const mock = vi.hoisted(() => ({
  redis: { get: vi.fn(), set: vi.fn(), eval: vi.fn(), exists: vi.fn() },
  ai: { enabled: true, model: "test", complete: vi.fn() },
  limit: vi.fn()
}));
vi.mock("@/lib/redis", () => ({ getRedis: () => mock.redis }));
vi.mock("@/lib/rate-limit", () => ({ rateLimit: mock.limit }));
vi.mock("./prospect-ai", () => ({
  OpenAiProspectClient: class {
    constructor() {
      return mock.ai;
    }
  }
}));
vi.mock("node:timers/promises", () => ({ setTimeout: async () => {} }));
const ctx = { userId: "sender", companyId: "snow", company: "Snowflake", role: "Platform Engineer" };
const body = "Could we connect? I’d love to learn about platform engineering at Snowflake.";

describe("role-specific LinkedIn note cache", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mock.ai.enabled = true;
    mock.limit.mockResolvedValue({ allowed: true });
    mock.ai.complete.mockResolvedValue({ body });
    mock.redis.set.mockResolvedValue("OK");
    mock.redis.get.mockResolvedValue(null);
  });
  it("generates with only role and company, stores the reusable body and releases the lock", async () => {
    expect(await getLinkedInNote(ctx)).toBe(body);
    expect(JSON.parse(mock.ai.complete.mock.calls[0][0].input)).toEqual({
      role: ctx.role,
      company: ctx.company
    });
    const key = mock.redis.get.mock.calls[0][0];
    expect(key).toMatch(/^discover:linkedin-note:v1:[a-f0-9]{64}$/);
    expect(mock.redis.set).toHaveBeenCalledWith(key, body, "EX", 2592000);
    expect(mock.redis.eval).toHaveBeenCalledWith(expect.any(String), 1, key + ":lock", expect.any(String));
  });
  it("separates accounts, companies and roles, and reuses hits without charging quota", async () => {
    mock.redis.get.mockResolvedValue(body);
    for (const change of [{}, { role: "Recruiter" }, { companyId: "another" }, { userId: "someone" }]) {
      expect(await getLinkedInNote({ ...ctx, ...change })).toBe(body);
    }
    expect(new Set(mock.redis.get.mock.calls.map(([k]) => k)).size).toBe(4);
    expect(mock.ai.complete).not.toHaveBeenCalled();
    expect(mock.limit).not.toHaveBeenCalled();
  });
  it("uses the winner’s result when another process holds the lock", async () => {
    mock.redis.get.mockResolvedValueOnce(null).mockResolvedValue(body);
    mock.redis.set.mockResolvedValue(null);
    expect(await getLinkedInNote(ctx)).toBe(body);
    expect(mock.ai.complete).not.toHaveBeenCalled();
    expect(mock.redis.eval).not.toHaveBeenCalled();
  });
  it.each([
    "",
    "x".repeat(246),
    "Hi Alex, connect with me.",
    "Contact me here https://example.com",
    "Dear [name], let's connect."
  ])("never stores unsafe or invalid content (%#)", async (value) => {
    mock.ai.complete.mockResolvedValue({ body: value });
    expect(await getLinkedInNote(ctx)).toBeNull();
    expect(mock.redis.set).toHaveBeenCalledTimes(1);
    expect(mock.redis.eval).toHaveBeenCalledOnce();
  });
  it("does not generate when disabled or over the rate limit", async () => {
    mock.ai.enabled = false;
    expect(await getLinkedInNote(ctx)).toBeNull();
    expect(mock.redis.get).not.toHaveBeenCalled();
    mock.ai.enabled = true;
    mock.limit.mockResolvedValue({ allowed: false });
    expect(await getLinkedInNote(ctx)).toBeNull();
    expect(mock.ai.complete).not.toHaveBeenCalled();
  });
  it("bounds a stalled Redis read without starting a paid request", async () => {
    vi.useFakeTimers();
    try {
      mock.redis.get.mockReturnValue(new Promise(() => {}));
      const result = expect(getLinkedInNote(ctx)).rejects.toThrow("cache timed out");
      await vi.advanceTimersByTimeAsync(1801);
      await result;
      expect(mock.ai.complete).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});
