import React from "react";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RecipientActivity } from "@/components/recipient-activity";
import { buildRecipientActivityItem } from "@/lib/recipient-activity";

describe("recipient activity rendering", () => {
  it("uses neutral Invalid styling and omits the permanent detail strip for a legacy external rejection", () => {
    const item = buildRecipientActivityItem({
      id: "legacy", recipientEmail: "person@example.com", recipientName: "Person",
      status: "FAILED", lastError: "Gmail rejected this recipient.",
      metadata: { failureCode: "GMAIL_SEND_REJECTED" },
      retryCount: 0, updatedAt: new Date(), nextRetryAt: null
    });
    const html = renderToStaticMarkup(React.createElement(RecipientActivity, {
      campaignId: "campaign", runId: "run", initialItems: [item], initialPage: 1, pageSize: 10, totalCount: 1
    }));
    expect(html).toContain("Invalid");
    expect(html).toContain("Gmail rejected this recipient.");
    expect(html).toContain('data-tone="neutral"');
    expect(html).not.toContain("Failed");
    expect(html).not.toContain("Permanent");
    expect(html).not.toContain('data-tone="danger"');
    expect(html).not.toContain("lucide-triangle-alert");
  });

  it("compacts the unconfirmed badge without losing the actual status or delivery reason", () => {
    const item = buildRecipientActivityItem({
      id: "unconfirmed", recipientEmail: "very.long.recipient.email.address@example.test",
      recipientName: "A particularly long recipient display name", status: "FAILED",
      lastError: "Email delivery could not be confirmed.", metadata: { failureCode: "DELIVERY_UNCONFIRMED" },
      retryCount: 0, updatedAt: new Date("2026-10-27T15:00:00Z"), nextRetryAt: null
    });
    expect(item.statusLabel).toBe("Delivery unconfirmed");
    const html = renderToStaticMarkup(React.createElement(RecipientActivity, {
      campaignId: "campaign", runId: "run", initialItems: [item], initialPage: 1, pageSize: 10, totalCount: 1
    }));
    expect(html).toContain('title="Delivery unconfirmed"');
    expect(html).toContain('aria-hidden="true">Unconfirmed</span>');
    expect(html).toContain('Delivery unconfirmed</span>');
    expect(html).toContain('title="very.long.recipient.email.address@example.test"');
    expect(html).toContain('title="A particularly long recipient display name"');
    expect(html).toContain('title="Email delivery could not be confirmed."');
    expect(html).toContain("Last attempt");
    expect(html).not.toContain("lucide-triangle-alert");
  });

  it("contains the recipient, badge and message text within the existing row's grid", () => {
    const css = readFileSync("src/components/recipient-activity.module.css", "utf8");
    const rule = (selector: string) => css.slice(css.indexOf(selector), css.indexOf("}", css.indexOf(selector)));
    expect(rule(".rowMain {")).toContain("grid-template-columns: auto minmax(0, 1.2fr) minmax(0, 8rem) minmax(0, 1.5fr)");
    expect(rule(".badge {")).toContain("max-width: 100%");
    expect(rule(".badge {")).toContain("overflow: hidden");
    expect(rule(".badge {")).toContain("text-overflow: ellipsis");
    expect(rule(".email {")).toContain("text-overflow: ellipsis");
    expect(rule(".name {")).toContain("text-overflow: ellipsis");
    expect(rule(".message {")).toContain("overflow-wrap: anywhere");
    expect(rule(".message {")).toContain("-webkit-line-clamp: 2");
  });

});
