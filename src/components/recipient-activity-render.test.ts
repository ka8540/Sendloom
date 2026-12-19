import React from "react";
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
});
