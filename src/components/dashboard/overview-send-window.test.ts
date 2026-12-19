import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { DailySendWindow } from "@/lib/daily-send-limit";
import {
  SendWindowCard, getQuotaPresentation, getQuotaSegments, resolveSelectedSender,
  sendWindowPreferenceKey, type SendWindowSender
} from "./overview-send-window";

const makeWindow = (used: number, limit: number, overrides: Partial<DailySendWindow> = {}): DailySendWindow => ({
  limit,
  sentLast24h: used,
  quotaUsedLast24h: used,
  remaining: Math.max(0, limit - used),
  ledgerAvailable: true,
  isBlocked: used >= limit,
  resetAt: null,
  oldestCountedSendAt: null,
  oldestCountedSubmissionAt: null,
  windowStart: "2026-12-17T18:00:00.000Z",
  windowEnd: "2026-12-18T18:00:00.000Z",
  ...overrides
});

const sender = (id: string, window: DailySendWindow, connected = true): SendWindowSender => ({
  senderProfileId: id,
  senderEmail: id + "@gmail.com",
  senderName: "Same Name",
  connected,
  window
});
const alpha = sender("alpha", makeWindow(15, 450, {
  oldestCountedSubmissionAt: "2026-12-18T04:00:00.000Z"
}));
const beta = sender("beta", makeWindow(360, 400, {
  oldestCountedSubmissionAt: "2026-12-18T12:00:00.000Z"
}));
const blocked = sender("blocked", makeWindow(320, 300, {
  resetAt: "2026-12-19T15:00:00.000Z"
}));
const unavailable = sender("unavailable", makeWindow(0, 450, { ledgerAvailable: false, remaining: 0 }));
const markup = (senders: SendWindowSender[]) =>
  renderToStaticMarkup(createElement(SendWindowCard, { userId: "user-a", senders }));

describe("Gmail quota display", () => {
  it("uses a connect action and no fake quota when there are no connected senders", () => {
    const html = markup([sender("disconnected", makeWindow(0, 450), false)]);
    expect(html).toContain("Connect Gmail");
    expect(html).toContain("/api/auth/google/connect?next=%2Fworkspace");
    expect(html).not.toContain("progressbar");
    expect(html).not.toContain("Healthy");
    expect(html).not.toContain("disconnected@gmail.com");
    expect(markup([])).toContain("Connect Gmail");
  });

  it("renders a static sender identity for one connected account", () => {
    const html = markup([alpha]);
    expect(html).toContain("alpha@gmail.com");
    expect(html).not.toContain('aria-haspopup="listbox"');
    expect(html).toContain('role="progressbar"');
    expect(html).toContain('aria-valuenow="15"');
    expect(html).toContain('aria-valuemax="450"');
    expect(html).toContain("435");
    expect(html).toContain("Healthy");
  });

  it("renders an interactive selector with the true first sender window, not a combined quota", () => {
    const html = markup([alpha, beta]);
    expect(html).toContain('aria-label="Choose Gmail account: alpha@gmail.com"');
    expect(html).toContain('aria-haspopup="listbox"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('data-overview-tour="gmail-send-window"');
    expect(html).not.toContain("href=");
    expect(html).not.toContain("850");
    expect(html).toContain('aria-valuemax="450"');
  });

  it("displays blocked quota and clamps only the progress bar, not the usage number", () => {
    const html = markup([blocked]);
    expect(html).toContain("Blocked");
    expect(html).toContain('aria-valuenow="300"');
    expect(html).toContain('aria-valuemax="300"');
    expect(html).toContain("320 of 300 quota slots used");
    expect(html).toContain("Resumes");
    expect(html).toContain("3:00 PM UTC");
    expect(html).toContain("width:100%");
  });

  it("renders a split meter with labels and exact proportional segments", () => {
    const html = markup([sender("sample", makeWindow(77, 450))]);
    expect(html).toContain("Used · rolling 24h");
    expect(html).toContain("Remaining");
    expect(html).toContain("373");
    expect(html.match(/sendMeterSegment/g)).toHaveLength(38);
    expect(html).toContain('aria-valuenow="77"');
    expect(html).toContain('aria-valuemax="450"');
    const segments = getQuotaSegments(77 / 450 * 100);
    expect(segments).toHaveLength(38);
    expect(segments.slice(0, 6)).toEqual(Array(6).fill(100));
    expect(segments[6]).toBeCloseTo((77 / 450 * 38 - 6) * 100);
    expect(segments.slice(7)).toEqual(Array(31).fill(0));
    expect(getQuotaSegments(0)).toEqual(Array(38).fill(0));
    expect(getQuotaSegments(100)).toEqual(Array(38).fill(100));
  });

  it("keeps exact sender quota, including a custom limit and independent resets", () => {
    const html = markup([beta]);
    expect(html).toContain("Near limit");
    expect(html).toContain("Next slot frees up");
    expect(html).toContain("12:00 PM UTC");
    expect(html).toContain('aria-valuemax="400"');
    expect(html).toContain('aria-valuenow="360"');
  });

  it("preserves the full email in the selected trigger and the accessible label", () => {
    const long = { ...alpha, senderEmail: "a.very.long.email.address.for.a.connected.sender@gmail.com" };
    const html = markup([long, beta]);
    expect(html).toContain(`title="${long.senderEmail}"`);
    expect(html).toContain(`aria-label="Choose Gmail account: ${long.senderEmail}"`);
  });

  it("never represents unavailable tracking as zero used or zero capacity", () => {
    const html = markup([unavailable]);
    expect(html).toContain("Tracking unavailable");
    expect(html).not.toContain("progressbar");
    expect(html).not.toContain("Healthy");
    expect(html).not.toContain("remaining");
  });
});

describe("account selection and independent windows", () => {
  it("selects by profile ID even when names match and keeps every metric sender-specific", () => {
    expect(alpha.senderName).toBe(beta.senderName);
    const selected = resolveSelectedSender([alpha, beta], "beta")!;
    expect(selected.senderEmail).toBe("beta@gmail.com");
    expect(selected.window).toBe(beta.window);
    expect(selected.window).toMatchObject({ quotaUsedLast24h: 360, limit: 400, remaining: 40 });
    expect(getQuotaPresentation(selected.window)).toEqual({
      tone: "near", usedPercent: 90, nextReset: "2026-12-19T12:00:00.000Z"
    });
    expect(getQuotaPresentation(alpha.window)).toMatchObject({
      tone: "ok", nextReset: "2026-12-19T04:00:00.000Z"
    });
  });

  it("preserves selection on refresh and reordering while using fresh windows", () => {
    const freshBeta = { ...beta, window: makeWindow(400, 400) };
    expect(resolveSelectedSender([freshBeta, alpha], "beta")).toBe(freshBeta);
    expect(getQuotaPresentation(freshBeta.window).tone).toBe("blocked");
  });

  it("falls back safely if selection is removed, disconnected, or belongs to an unknown user", () => {
    expect(resolveSelectedSender([alpha, beta], "foreign-id")).toBe(alpha);
    expect(resolveSelectedSender([alpha], "beta")).toBe(alpha);
    expect(resolveSelectedSender([{ ...beta, connected: false }, alpha], "beta")).toBe(alpha);
    expect(resolveSelectedSender([{ ...beta, connected: false }], "beta")).toBeNull();
    expect(resolveSelectedSender([], "beta")).toBeNull();
  });

  it("namespaces persistence by Sendloom user ID", () => {
    expect(sendWindowPreferenceKey("user-a")).not.toBe(sendWindowPreferenceKey("user-b"));
  });

  it("uses the server's blocked reset time and caps over-limit progress", () => {
    expect(getQuotaPresentation(blocked.window)).toEqual({
      tone: "blocked", usedPercent: 100, nextReset: "2026-12-19T15:00:00.000Z"
    });
  });
});
