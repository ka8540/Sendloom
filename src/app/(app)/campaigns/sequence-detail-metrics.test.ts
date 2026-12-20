import { readFileSync } from "node:fs";

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { SequenceDetailMetrics } from "./[id]/sequence-detail-metrics";

// Source-level guarantees for the sequence detail metric cards. The page is a
// server component (not renderable in the node test environment), so these
// follow the repo's node-only source-assertion convention: the cards must be
// wired to the shared per-recipient disposition classification so invalid
// recipient bounces can never inflate Successful sends or vanish from the summary.

const DETAIL_PAGE = readFileSync("src/app/(app)/campaigns/[id]/page.tsx", "utf8");
const DETAIL_CSS = readFileSync("src/app/(app)/campaigns/[id]/page.module.css", "utf8");
const SETUP_CSS = readFileSync("src/components/campaign-setup-editor.module.css", "utf8");
const ACTION_FILES = [
  "src/components/campaign-bounce-check-button.tsx",
  "src/components/campaign-detail-delete-button.tsx",
  "src/components/campaign-launch-button.tsx",
  "src/components/campaign-pause-resume-button.tsx",
  "src/components/campaign-retry-failed-button.tsx",
  "src/components/campaign-schedule-editor.tsx"
].map((file) => readFileSync(file, "utf8"));

describe("sequence detail metric cards — truthful recipient rollups", () => {
  it("classifies recipients with the shared overview disposition helper", () => {
    expect(DETAIL_PAGE).toContain("summarizeRecipientOverviewDispositions(dispositionJobs)");
  });

  it("passes all outcomes and the displayed audience from the same run to the strip", () => {
    expect(DETAIL_PAGE).toContain("counts={dispositionCounts}");
    expect(DETAIL_PAGE).toContain("audienceSize={displayRun?.totalRecipients ?? campaign.import.rowCount ?? 0}");
    expect(DETAIL_PAGE).toContain("isFromPreviousRun={isFromPreviousRun}");
    expect(DETAIL_PAGE).not.toMatch(/sentCount\s*\?\?\s*0\)\s*\+\s*\(run\?\.openedCount/);
  });

  it("renders exactly four metrics with actual counts and one-decimal percentages", () => {
    const html = renderToStaticMarkup(createElement(SequenceDetailMetrics, {
      audienceSize: 35,
      counts: { sent: 18, skipped: 17, needsAttention: 0, pending: 0 },
      hasRun: true,
      isFromPreviousRun: false
    }));
    expect(html.match(/<article/g)).toHaveLength(4);
    expect(html).toContain("Audience size");
    expect(html).toContain("Successful sends");
    expect(html).toContain("Skipped / invalid");
    expect(html).toContain("Needs attention");
    expect(html).toContain("Accepted by provider");
    expect(html).toContain("100% processed");
    expect(html).toContain("51.4% of audience");
    expect(html).toContain("48.6% of audience");
    expect(html).toContain("0% of audience");
    expect(html).toContain('data-tone="neutral"');
    expect(html).not.toContain("Replies");
  });

  it("distinguishes real issues, pending recipients and previous-run context", () => {
    const html = renderToStaticMarkup(createElement(SequenceDetailMetrics, {
      audienceSize: 20,
      counts: { sent: 5, skipped: 3, needsAttention: 2, pending: 10 },
      hasRun: true,
      isFromPreviousRun: true
    }));
    expect(html).toContain("50% processed");
    expect(html).toContain("25% of audience");
    expect(html).toContain("15% of audience");
    expect(html).toContain("10% of audience");
    expect(html).toContain("Last run");
    expect(html).toContain('data-tone="attention"');
    expect(html).not.toContain("No issues reported");
  });

  it("does not fabricate percentages before launch or divide by a zero audience", () => {
    const counts = { sent: 0, skipped: 0, needsAttention: 0, pending: 0 };
    for (const hasRun of [false, true]) {
      const html = renderToStaticMarkup(createElement(SequenceDetailMetrics, {
        audienceSize: hasRun ? 0 : 30,
        counts,
        hasRun,
        isFromPreviousRun: false
      }));
      expect(html).toContain(hasRun ? "No recipients" : "Not launched");
      expect(html).not.toMatch(/NaN|Infinity|% of audience/);
    }
  });

  it("uses the shared unified strip with four, two and one columns", () => {
    expect(DETAIL_CSS).toMatch(/\.metrics\s*\{[^}]*grid-template-columns:\s*repeat\(4,/);
    expect(DETAIL_CSS).toContain("@container (max-width: 1110px)");
    expect(DETAIL_CSS).toContain("@container (max-width: 620px)");
    expect(DETAIL_CSS).toContain(".metricCard + .metricCard::before");
    expect(DETAIL_PAGE).toContain('data-tour-sequence-detail="delivery-stats"');
  });

  it("keeps Needs attention for real failures only without replacing the skipped metric", () => {
    expect(DETAIL_PAGE).toContain("const issueCount = dispositionCounts.needsAttention");
    expect(DETAIL_PAGE).toMatch(/issueCount > 0 && !isActiveRun && !isPausedRun/);
    expect(DETAIL_PAGE).toContain('data-tone={sequenceStatusTone}');
  });

  it("avoids a duplicate run-state pill while keeping icon-only actions", () => {
    expect(DETAIL_PAGE).not.toContain("className={styles.runState}");
    expect(DETAIL_PAGE).toContain("<span>Current run</span>");
    expect(DETAIL_PAGE).toContain('data-tone={sequenceStatusTone}');
    expect(DETAIL_PAGE).not.toContain("className={styles.primaryAction}");
    expect(DETAIL_PAGE).toContain("iconOnly");
    expect(DETAIL_CSS).toContain(".actionBar :global(.sequence-detail-action)");
    expect(DETAIL_CSS).toContain("border-radius: 999px");
    expect(DETAIL_CSS).toContain("width: 3.15rem");
    expect(DETAIL_CSS).toContain("width: var(--detail-action-expanded-width)");
    expect(DETAIL_CSS).toContain(".sequence-detail-action:disabled");
    expect(ACTION_FILES.every((source) => source.includes("iconOnly?: boolean"))).toBe(true);
  });

  it("keeps actions accessible while using inline hover labels instead of duplicate tooltips", () => {
    expect(DETAIL_PAGE).toContain('className="sequence-detail-action__label"');
    expect(DETAIL_PAGE).toContain('campaign.lastValidatedAt ? "Revalidate" : "Validate"');
    expect(DETAIL_PAGE).not.toContain("data-tooltip={validationButtonLabel}");
    for (const actionSource of ACTION_FILES) {
      const actionButton = actionSource.match(/<button[\s\S]*?data-action=[\s\S]*?<\/button>/)?.[0] ?? "";
      expect(actionSource).toContain("aria-label=");
      expect(actionSource).toContain("sequence-detail-action__label");
      expect(actionButton).not.toBe("");
      expect(actionButton).not.toContain("data-tooltip=");
      expect(actionButton).not.toContain("title=");
    }
  });

  it("uses short, non-wrapping visible labels while preserving descriptive accessible names", () => {
    expect(DETAIL_CSS).toContain("white-space: nowrap");
    expect(DETAIL_PAGE).toContain('campaign.lastValidatedAt ? "Revalidate" : "Validate"');
    expect(DETAIL_CSS).toMatch(/data-action="refresh"[^}]*--detail-action-expanded-width:\s*8\.8rem/);
    expect(ACTION_FILES[0]).toContain('pending ? "Checking…" : "Bounces"');
    expect(ACTION_FILES[1]).toContain('pending ? "Deleting…" : "Delete"');
    expect(ACTION_FILES[2]).toContain('props.label === "Relaunch sequence" ? "Relaunch" : "Launch"');
    expect(ACTION_FILES[3]).toContain('props.isPaused ? "Relaunch" : "Pause"');
    expect(ACTION_FILES[3]).toContain('props.isPaused ? "run" : "pause"');
    expect(DETAIL_CSS).toContain('.sequence-detail-action[data-action="pause"]');
    expect(ACTION_FILES[4]).toContain('pending ? "Retrying…" : "Retry"');
    expect(ACTION_FILES[5]).toContain('className="sequence-detail-action__label">Edit</span>');
    expect(ACTION_FILES.join("\n")).toContain(
      'aria-label={props.iconOnly ? (pending ? "Launching sequence" : props.label) : undefined}'
    );
    expect(ACTION_FILES.join("\n")).toContain('aria-label={props.iconOnly ? "Edit sequence" : undefined}');
  });

  it("keeps Sequence setup icon controls fully rounded", () => {
    expect(SETUP_CSS).toMatch(/\.headerIconAction\s*\{[^}]*border-radius:\s*999px/);
    expect(SETUP_CSS).toMatch(/\.rowAction\s*\{[^}]*border-radius:\s*999px/);
  });
});
