import { afterEach, expect, it, vi } from "vitest";
import { unsubscribeUrl } from "./outreach-unsubscribe";

vi.mock("@/lib/env", () => ({
  env: { APP_BASE_URL: "https://sendloom.net", TRACKING_SECRET: "test-only" }
}));

const target = { userId: "owner", campaignId: "sequence", email: "test@example.org", kind: "INITIAL" } as const;
afterEach(() => vi.unstubAllEnvs());

it("keeps preview links off production when APP_BASE_URL is shared", () => {
  vi.stubEnv("VERCEL_ENV", "preview");
  vi.stubEnv("VERCEL_BRANCH_URL", "sendloom-git-testing.vercel.app");
  vi.stubEnv("VERCEL_URL", "sendloom-build.vercel.app");
  expect(new URL(unsubscribeUrl(target)).origin).toBe("https://sendloom-git-testing.vercel.app");
  vi.stubEnv("VERCEL_BRANCH_URL", undefined);
  expect(new URL(unsubscribeUrl(target)).origin).toBe("https://sendloom-build.vercel.app");
  vi.stubEnv("VERCEL_URL", undefined);
  expect(() => unsubscribeUrl(target)).toThrow("Set a preview origin");
});

it("targets the canonical production host directly even when a branch alias exists", () => {
  vi.stubEnv("VERCEL_ENV", "production");
  vi.stubEnv("VERCEL_BRANCH_URL", "sendloom-git-master.vercel.app");
  expect(new URL(unsubscribeUrl(target)).origin).toBe("https://www.sendloom.net");
});
