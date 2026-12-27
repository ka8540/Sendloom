import { readFileSync } from "node:fs";

import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { EmailFormatPanel } from "@/components/prospects/prospect-detail-view";
import type { CompanyDetail } from "@/components/prospects/prospect-graphql";

import {
  buildQualitySegments,
  deriveDiscoverQualitySummary,
  describeQualitySummary,
  qualityPercent,
  resolveNextEmailFormatMode,
  type EmailFormatActionMode
} from "@/components/prospects/prospect-view";

const DETAIL_SOURCE = readFileSync("src/components/prospects/prospect-detail-view.tsx", "utf8");
const CSS = readFileSync("src/components/prospects/prospects-dashboard.module.css", "utf8");
const CLIENT_GRAPHQL = readFileSync("src/components/prospects/prospect-graphql.ts", "utf8");

// A realistic 40-person result: 12 high, 14 medium, 5 low, 5 unavailable,
// 2 invalid, 1 suppressed, 1 verified.
const SAMPLE_COUNTS = [
  { status: "VERIFIED", count: 1 },
  { status: "INFERRED_HIGH", count: 12 },
  { status: "INFERRED_MEDIUM", count: 14 },
  { status: "INFERRED_LOW", count: 5 },
  { status: "UNAVAILABLE", count: 5 },
  { status: "INVALID", count: 2 },
  { status: "SUPPRESSED", count: 1 }
];

// ---------------------------------------------------------------------------
// Data quality — the summary is derived from real person statuses.
// ---------------------------------------------------------------------------

describe("Discover quality summary derivation", () => {
  it("counts total, usable, unavailable, invalid, suppressed, and needs-review from person statuses", () => {
    const summary = deriveDiscoverQualitySummary(SAMPLE_COUNTS);
    expect(summary.total).toBe(40);
    // usable mirrors export eligibility: VERIFIED + all INFERRED_* levels.
    expect(summary.usable).toBe(32);
    expect(summary.unavailable).toBe(5);
    expect(summary.invalid).toBe(2);
    expect(summary.suppressed).toBe(1);
    // needsReview is the documented overlapping subset of usable (INFERRED_LOW).
    expect(summary.needsReview).toBe(5);
    expect(summary.verified).toBe(1);
  });

  it("never double-counts: the exclusive categories sum to the total", () => {
    const summary = deriveDiscoverQualitySummary(SAMPLE_COUNTS);
    expect(summary.usable + summary.unavailable + summary.invalid + summary.suppressed).toBe(summary.total);
  });

  it("treats unknown legacy statuses as unavailable rather than inventing a category", () => {
    const summary = deriveDiscoverQualitySummary([{ status: "SOMETHING_LEGACY", count: 3 }]);
    expect(summary.total).toBe(3);
    expect(summary.unavailable).toBe(3);
    expect(summary.usable).toBe(0);
  });

  it("handles empty, null, and malformed counts without NaN", () => {
    for (const input of [[], null, undefined, [{ status: "INFERRED_HIGH", count: Number.NaN }]]) {
      const summary = deriveDiscoverQualitySummary(input);
      for (const value of Object.values(summary)) {
        expect(Number.isNaN(value)).toBe(false);
      }
      expect(summary.total).toBe(0);
    }
  });

  it("zero-safe percentages never produce NaN", () => {
    expect(qualityPercent(0, 0)).toBe(0);
    expect(qualityPercent(5, 0)).toBe(0);
    expect(qualityPercent(Number.NaN, 40)).toBe(0);
    expect(qualityPercent(32, 40)).toBe(80);
  });
});

describe("Discover quality segments (visualization)", () => {
  it("builds mutually exclusive segments whose shares total 100%", () => {
    const segments = buildQualitySegments(SAMPLE_COUNTS);
    const totalShare = segments.reduce((sum, segment) => sum + segment.share, 0);
    expect(Math.round(totalShare)).toBe(100);
    const totalCount = segments.reduce((sum, segment) => sum + segment.count, 0);
    expect(totalCount).toBe(40);
  });

  it("omits zero-count statuses so the legend never renders empty rows", () => {
    const segments = buildQualitySegments([
      { status: "INFERRED_HIGH", count: 4 },
      { status: "SUPPRESSED", count: 0 }
    ]);
    expect(segments.map((segment) => segment.status)).toEqual(["INFERRED_HIGH"]);
  });

  it("returns no segments for a zero-result search (the empty state renders instead)", () => {
    expect(buildQualitySegments([])).toEqual([]);
    expect(buildQualitySegments(null)).toEqual([]);
  });

  it("labels every segment with the People-table badge vocabulary (color is never the only signal)", () => {
    const segments = buildQualitySegments(SAMPLE_COUNTS);
    expect(segments.map((segment) => segment.label)).toEqual([
      "Verified",
      "Inferred · High",
      "Inferred · Medium",
      "Inferred · Low",
      "Unavailable",
      "Invalid",
      "Suppressed"
    ]);
  });
});

describe("Discover quality accessible summary", () => {
  it("describes the rollup in plain language", () => {
    expect(describeQualitySummary(deriveDiscoverQualitySummary(SAMPLE_COUNTS))).toBe(
      "32 usable, 5 unavailable, 2 invalid, and 1 suppressed out of 40 people."
    );
  });

  it("has a safe zero state", () => {
    expect(describeQualitySummary(deriveDiscoverQualitySummary([]))).toBe(
      "No people with email-quality information yet."
    );
  });

  it("is wired to the visualization as its accessible name", () => {
    expect(DETAIL_SOURCE).toContain('role="img"');
    expect(DETAIL_SOURCE).toContain("aria-label={`Email quality distribution: ${description}`}");
    // The same description renders as a visible caption too.
    expect(DETAIL_SOURCE).toContain("styles.qualityCaption");
  });
});

// ---------------------------------------------------------------------------
// Action-mode bug — the three corrections are one exclusive mode.
// ---------------------------------------------------------------------------

describe("email-format action mode is exclusive", () => {
  it("opens a requested mode and closes the previous one", () => {
    let mode: EmailFormatActionMode = "none";
    mode = resolveNextEmailFormatMode(mode, "source-url");
    expect(mode).toBe("source-url");
    // Fix manually closes source and opens only manual.
    mode = resolveNextEmailFormatMode(mode, "manual-fix");
    expect(mode).toBe("manual-fix");
  });

  it("re-pressing the active mode closes it", () => {
    expect(resolveNextEmailFormatMode("source-url", "source-url")).toBe("none");
    expect(resolveNextEmailFormatMode("manual-fix", "manual-fix")).toBe("none");
  });

  it("repeated presses of another mode can never stack editors", () => {
    let mode: EmailFormatActionMode = "manual-fix";
    mode = resolveNextEmailFormatMode(mode, "source-url");
    mode = resolveNextEmailFormatMode(mode, "source-url");
    // Toggled open then closed — never two open at once.
    expect(mode).toBe("none");
  });
});

describe("detail view uses one controlled mode (no independent booleans)", () => {
  it("holds a single EmailFormatActionMode state initialised to none", () => {
    expect(DETAIL_SOURCE).toContain('useState<EmailFormatActionMode>("none")');
  });

  it("the old independent editor booleans are gone", () => {
    expect(DETAIL_SOURCE).not.toContain("showFormatSource");
    expect(DETAIL_SOURCE).not.toContain("showManualFormat");
  });

  it("renders the editors inside ONE stable container that swaps by mode", () => {
    expect(DETAIL_SOURCE).toContain("styles.editorShell");
    // Exactly one editor shell exists.
    expect(DETAIL_SOURCE.split("styles.editorShell").length - 1).toBe(1);
    // Each editor renders only for its own mode.
    expect(DETAIL_SOURCE).toContain('actionMode === "source-url" && (');
    expect(DETAIL_SOURCE).toContain('actionMode === "manual-fix" && (');
    expect(DETAIL_SOURCE).toContain('actionMode === "ai-refresh" && (');
    // The active mode is observable for tests/tour tooling.
    expect(DETAIL_SOURCE).toContain("data-discover-action-mode={actionMode}");
  });

  it("mode buttons expose pressed state and route through the exclusive resolver", () => {
    expect(DETAIL_SOURCE).toContain('aria-pressed={actionMode === "source-url"}');
    expect(DETAIL_SOURCE).toContain('aria-pressed={actionMode === "manual-fix"}');
    expect(DETAIL_SOURCE).toContain("resolveNextEmailFormatMode(current, requested)");
  });

  it("resets the mode and editor drafts when the route's search changes", () => {
    const effect = DETAIL_SOURCE.match(/useEffect\(\(\) => \{[\s\S]*?\}, \[searchId\]\);/)?.[0] ?? "";
    expect(effect).toContain('setFormatActionMode("none")');
    expect(effect).toContain('setFormatSourceUrl("")');
    expect(effect).toContain('setManualEmailDomain("")');
    expect(effect).toContain("setSelection(createEmptyProspectSelection())");
  });

  it("loading blocks duplicate submissions and conflicting modes", () => {
    // Every correction handler re-entry-guards on the shared in-flight flag.
    expect(DETAIL_SOURCE.split("if (refreshingFormat) {").length - 1).toBeGreaterThanOrEqual(4);
    // All three mode buttons disable while a correction runs.
    expect(DETAIL_SOURCE.split("disabled={refreshingFormat}").length - 1).toBeGreaterThanOrEqual(3);
    // Clear loading labels.
    expect(DETAIL_SOURCE).toContain('"Parsing…"');
    expect(DETAIL_SOURCE).toContain('"Applying…"');
    expect(DETAIL_SOURCE).toContain('"Refreshing…"');
  });

  it("success returns to none; failure keeps the relevant editor open without appending", () => {
    // Source/manual success paths close the editor.
    expect(DETAIL_SOURCE).toMatch(/setFormatActionMode\("none"\);\s*\n\s*setFormatSourceUrl\(""\);/);
    // Failure paths set an in-app error (no native alerts) and return early.
    expect(DETAIL_SOURCE).not.toContain("window.alert(");
    expect(DETAIL_SOURCE).not.toContain("window.confirm(");
    expect(DETAIL_SOURCE).toContain("Could not refresh the email format.");
    expect(DETAIL_SOURCE).toContain("Could not apply the manual email format.");
  });

  it("keeps source URL failures distinct even when an older format exists", () => {
    expect(DETAIL_SOURCE).toContain('case "INVALID_SOURCE_URL"');
    expect(DETAIL_SOURCE).toContain('case "BLOCKED_SOURCE_URL"');
    expect(DETAIL_SOURCE).toContain('case "SOURCE_FETCH_ERROR"');
    expect(DETAIL_SOURCE).toContain('case "SOURCE_PARSER_ERROR"');
    expect(DETAIL_SOURCE.indexOf('company.emailFormatDiscoveryStatus === "FOUND"'))
      .toBeLessThan(DETAIL_SOURCE.indexOf('case "NO_EVIDENCE"'));
  });

  it("still calls the existing backend mutations for each action", () => {
    expect(DETAIL_SOURCE).toContain("REFRESH_COMPANY_EMAIL_FORMAT_MUTATION");
    expect(DETAIL_SOURCE).toContain("DISCOVER_COMPANY_EMAIL_FORMAT_MUTATION");
    expect(DETAIL_SOURCE).toContain("SET_COMPANY_EMAIL_INFERENCE_OVERRIDE_MUTATION");
    expect(DETAIL_SOURCE).toContain("normalizeBusinessDomainInput(manualEmailDomain)");
  });
});

// ---------------------------------------------------------------------------
// Layout — consolidation, responsiveness, and theme discipline.
// ---------------------------------------------------------------------------

describe("redesigned detail layout contracts", () => {
  it("does not repeat the summary information across several large cards", () => {
    // The four duplicate top cards (company / people / email format / status)
    // are gone with their tour markers.
    for (const removed of ["company-summary", "people-summary", "email-format-summary", "summaryGrid", "summaryCard"]) {
      expect(DETAIL_SOURCE).not.toContain(removed);
    }
    // The status target lives on the non-ready status card only.
    expect(DETAIL_SOURCE.split('data-discover-tour="status-summary"').length - 1).toBe(1);
  });

  it("renders the quality summary and email-format panel exactly once each", () => {
    expect(DETAIL_SOURCE.split('data-discover-tour="quality-summary"').length - 1).toBe(2); // card + its skeleton
    expect(DETAIL_SOURCE.split('data-discover-tour="company-details"').length - 1).toBe(1);
  });

  it("keeps the summary grids reflowable (no fixed four-across row)", () => {
    expect(CSS).toMatch(/\.qualityStats\s*\{[^}]*repeat\(auto-fit,\s*minmax\(/s);
    expect(CSS).toMatch(/\.companyMetaGrid\s*\{[^}]*repeat\(auto-fit,\s*minmax\(/s);
  });

  it("introduces no oversized landing-page typography", () => {
    // Page heading keeps the existing dashboard size; card headings stay compact.
    expect(CSS).toMatch(/\.detailHeaderTitle\s*\{[^}]*font-size:\s*1\.7rem/s);
    expect(CSS).toMatch(/\.panelTitle\s*\{[^}]*font-size:\s*1\.12rem/s);
    // The new quality styles never exceed the existing metric size.
    const qualityBlocks = CSS.match(/\.quality[A-Za-z]+\s*\{[^}]*\}/gs) ?? [];
    for (const block of qualityBlocks) {
      const size = block.match(/font-size:\s*([\d.]+)rem/);
      if (size) {
        expect(Number.parseFloat(size[1])).toBeLessThanOrEqual(1.35);
      }
    }
  });

  it("uses theme tokens (dark + light) for the new visual system", () => {
    for (const cls of [".qualityHeadline", ".qualityStat", ".editorPanel", ".inferredTag", ".dangerGhostButton"]) {
      const block = CSS.match(new RegExp(`\\${cls}\\s*\\{[^}]*\\}`, "s"))?.[0] ?? "";
      expect(block).toContain("var(--");
    }
  });

  it("distinguishes suppressed from invalid by pattern, not hue alone", () => {
    expect(CSS).toMatch(/\.qualityToneSuppressed\s*\{[^}]*repeating-linear-gradient/s);
  });

  it("respects prefers-reduced-motion for the new animations", () => {
    const reduced = CSS.match(/@media \(prefers-reduced-motion: reduce\)\s*\{[\s\S]*?\n\}/)?.[0] ?? "";
    expect(reduced).toContain(".qualityBarTrack");
    expect(reduced).toContain(".editorPanel");
    expect(reduced).toContain("animation: none");
  });

  it("adds no page-level horizontal overflow rules", () => {
    const editorShell = CSS.match(/\.editorShell\s*\{[^}]*\}/s)?.[0] ?? "";
    expect(editorShell).not.toMatch(/overflow-x|min-width:\s*[1-9]/);
    const qualityCard = CSS.match(/\.qualityCard\s*\{[^}]*\}/s)?.[0] ?? "";
    expect(qualityCard).not.toMatch(/overflow-x|min-width:\s*[1-9]/);
  });

  it("keeps Delete available but visually secondary in the header", () => {
    expect(DETAIL_SOURCE).toContain("styles.dangerGhostButton");
    expect(DETAIL_SOURCE).toContain('data-discover-tour="delete-search"');
    // Quiet at rest: transparent until hover/focus shows destructive intent.
    expect(CSS).toMatch(/\.dangerGhostButton\s*\{[^}]*background:\s*transparent/s);
  });
});

describe("compact email-format evidence UI", () => {
  it("keeps source cards and agreement status but never renders stored evidence prose", () => {
    expect(DETAIL_SOURCE).toContain("<EvidenceItem");
    expect(DETAIL_SOURCE).toContain("emailFormatEvidenceSummary({");
    expect(DETAIL_SOURCE).toContain("styles.evidenceAgreement");
    expect(DETAIL_SOURCE).not.toContain("{company.emailFormatReason}");
    expect(DETAIL_SOURCE).not.toContain('title="Why this format was selected"');
  });

  it("groups domain and pattern confidence together and places source evidence alongside the format", () => {
    const panel = DETAIL_SOURCE.slice(DETAIL_SOURCE.indexOf("function EmailFormatPanel("), DETAIL_SOURCE.indexOf("function EvidenceItem("));
    expect(panel).toMatch(/Email domain[\s\S]*<ConfidenceIndicator level=\{emailConfidence\} \/>[\s\S]*Email pattern[\s\S]*<ConfidenceIndicator level=\{company.patternConfidence\} \/>/);
    expect(panel).toContain("styles.formatMetadata");
    expect(panel).toContain("styles.formatOverview");
    expect(panel).toContain("styles.evidenceSupport");
    expect(panel).toContain("styles.evidenceConflict");
    expect(panel).toContain("{evidenceSummary}");
    expect(panel).toContain('hasEmailFormat && (');
    expect(panel).toContain('Inferred · not verified');
  });

  it("preserves source-link semantics and all three correction actions", () => {
    const evidence = DETAIL_SOURCE.slice(DETAIL_SOURCE.indexOf("function EvidenceItem("), DETAIL_SOURCE.indexOf("function SearchCompanyCard("));
    expect(evidence).toContain('<a className={styles.evidenceItem} href={sourceUrl} target={EXTERNAL_LINK_TARGET} rel={EXTERNAL_LINK_REL}>');
    expect(evidence).toContain('<span className={styles.evidenceItem}>{content}</span>');
    expect(evidence).toContain("Public email format source");
    expect(DETAIL_SOURCE).toContain('onClick={() => onDiscoverEmailFormat(company, hasEmailFormat)}');
    expect(DETAIL_SOURCE).toContain('onClick={() => onSelectMode("source-url")}');
    expect(DETAIL_SOURCE).toContain('onClick={() => onSelectMode("manual-fix")}');
  });

  it("uses a two-pane layout with responsive stacking, wrap-safe evidence and theme tokens", () => {
    expect(CSS).toMatch(/\.formatOverview\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1.6fr\) minmax\(0, 1fr\)/s);
    expect(CSS).toMatch(/@container \(max-width: 52rem\)\s*\{\s*\.formatOverview,\s*\.formatActions\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\)/s);
    expect(CSS).toMatch(/\.evidenceContent\s*\{[^}]*overflow-wrap:\s*anywhere/s);
    expect(CSS).toMatch(/\.formatDetails,\s*\.evidencePanel\s*\{[^}]*background:\s*var\(--surface-soft\)/s);
    expect(CSS).toMatch(/\.formatButtonRow \.formatPrimaryButton\s*\{[^}]*background:\s*var\(--accent\)/s);
    expect(CSS).toMatch(/\.emailFormatCard a:focus-visible,\s*\.emailFormatCard button:focus-visible/s);
  });

  it("uses concise refresh results and lets the card shrink naturally", () => {
    expect(DETAIL_SOURCE).toContain('"Email format discovered successfully from public evidence. Generated addresses remain inferred."');
    expect(DETAIL_SOURCE).toContain('"No public email-format evidence was found."');
    expect(DETAIL_SOURCE).toContain('"The provider response could not be parsed safely. Email-format discovery will be retried."');
    expect(DETAIL_SOURCE).not.toContain('"Evidence remains inconclusive. Review the format manually."');
    expect(CSS).toContain(".evidenceAgreement");
    const evidencePanel = CSS.match(/\.evidencePanel\s*\{[^}]*\}/s)?.[0] ?? "";
    expect(evidencePanel).not.toContain("min-height");
  });
});

// ---------------------------------------------------------------------------
// Regression — existing behavior the redesign must not break.
// ---------------------------------------------------------------------------

describe("redesign regression contracts", () => {
  it("keeps Add More, export, Imports, selection, pagination, and delete wiring", () => {
    for (const kept of [
      "ADD_MORE_DISCOVER_PEOPLE_MUTATION",
      "PREPARE_PROSPECT_EXPORT_MUTATION",
      "CREATE_PROSPECT_IMPORT_MUTATION",
      "REVIEW_PROSPECT_SELECTION_MUTATION",
      "DELETE_COMPANY_MUTATION",
      "handlePeopleNext",
      "handlePeoplePrev",
      "FloatingSelectionDock"
    ]) {
      expect(DETAIL_SOURCE).toContain(kept);
    }
  });

  it("moves the inferred-email notice into the table heading and keeps role filters", () => {
    expect(DETAIL_SOURCE).toContain("INFERRED_EMAIL_NOTICE");
    expect(DETAIL_SOURCE).toContain('data-discover-tour="role-filters"');
    expect(DETAIL_SOURCE).toContain('data-discover-tour="inferred-warning"');
    expect(DETAIL_SOURCE).not.toContain("styles.noticeBanner");
    expect(DETAIL_SOURCE).toContain("styles.inferredEmailInfo");
    expect(DETAIL_SOURCE).toContain('role="tooltip"');
    expect(DETAIL_SOURCE).toContain("aria-describedby={INFERRED_EMAIL_TOOLTIP_ID}");
    expect(CSS).toContain(".inferredEmailInfoWrap:hover .inferredEmailTooltip");
    expect(CSS).toContain(".inferredEmailInfoWrap:focus-within .inferredEmailTooltip");
  });

  it("reads the quality data from the company detail payload (no fabricated analytics)", () => {
    expect(DETAIL_SOURCE).toContain("deriveDiscoverQualitySummary(company.emailStatusCounts)");
    expect(DETAIL_SOURCE).toContain("buildQualitySegments(company.emailStatusCounts)");
  });

  it("one hard-bounced address out of 38 reads Invalid, never a Sendloom failure (missed-bounce regression)", () => {
    // The server overlay reports the hard-bounced person as INVALID (a bad
    // ADDRESS, not an app failure) — the summary follows without a new search.
    const summary = deriveDiscoverQualitySummary([
      { status: "INFERRED_HIGH", count: 37 },
      { status: "INVALID", count: 1 }
    ]);
    expect(summary.total).toBe(38);
    expect(summary.usable).toBe(37);
    expect(summary.invalid).toBe(1);
    expect(qualityPercent(summary.usable, summary.total)).toBe(97);
    expect(describeQualitySummary(summary)).toBe(
      "37 usable, 0 unavailable, 1 invalid, and 0 suppressed out of 38 people."
    );
    const segments = buildQualitySegments([
      { status: "INFERRED_HIGH", count: 37 },
      { status: "INVALID", count: 1 }
    ]);
    expect(segments.map((segment) => segment.label)).toEqual(["Inferred · High", "Invalid"]);
    // The person-level vocabulary has no "Failed" — that word is reserved for
    // Discover searches that themselves failed to process.
    expect(segments.some((segment) => segment.label === "Failed")).toBe(false);
  });

  it("selects emailStatusCounts in the detail query and every format mutation payload", () => {
    // 1 type declaration + 4 GraphQL documents (detail query + 3 corrections),
    // so the summary refreshes after every correction without extra requests.
    expect(CLIENT_GRAPHQL.split("emailStatusCounts").length - 1).toBe(5);
    expect(CLIENT_GRAPHQL).toMatch(/emailStatusCounts \{\s*status\s*count\s*\}/);
  });
});

// ---------------------------------------------------------------------------
// Review import / export dialog — compact typography + footer polish.
// Pure UI: these lock the structure and the scoped CSS scale so the shared
// modal/panel/button classes stay untouched and all wiring is preserved.
// ---------------------------------------------------------------------------

describe("review import dialog UI", () => {
  it("keeps the accessible dialog shell (title association + close control)", () => {
    expect(DETAIL_SOURCE).toContain('aria-labelledby="prospect-review-title"');
    expect(DETAIL_SOURCE).toContain('id="prospect-review-title"');
    // The one shared circular close control, with an accessible name.
    expect(DETAIL_SOURCE).toContain('<CircularCloseButton label="Close" onClick={onClose} disabled={busy} />');
  });

  it("renders exactly the four stat cards, unchanged labels", () => {
    for (const label of ["<dt>Selected</dt>", "<dt>Exportable</dt>", "<dt>Unavailable email</dt>", "<dt>Suppressed</dt>"]) {
      expect(DETAIL_SOURCE).toContain(label);
    }
  });

  it("is action-specific: one primary action driven by the mode that opened it", () => {
    // Cancel (tertiary) stays outside the action group and closes the dialog.
    expect(DETAIL_SOURCE).toContain("<button type=\"button\" className={styles.ghostButton} onClick={onClose} disabled={busy}>");
    // The single confirm button is wired to the mode-resolved handler…
    expect(DETAIL_SOURCE).toContain('const isExport = intent === "download";');
    expect(DETAIL_SOURCE).toContain("const onConfirm = isExport ? onDownload : onImport;");
    expect(DETAIL_SOURCE).toContain("className={styles.primaryButton} onClick={onConfirm}");
    // …with export-only and import-only labels chosen by the mode.
    expect(DETAIL_SOURCE).toContain("`Export ${exportableCount} records`");
    expect(DETAIL_SOURCE).toContain("`Import ${exportableCount} records`");
    expect(DETAIL_SOURCE).toContain('isExport ? "Review export" : "Review import"');
    // The old combined footer (both actions at once) is gone.
    expect(DETAIL_SOURCE).not.toContain("`Download ${exportableCount} records`");
    expect(DETAIL_SOURCE).not.toContain("`Add ${exportableCount} records to Imports`");
  });

  it("keeps exactly one action in the right-anchored footer cluster (Cancel left)", () => {
    // A single presentational wrapper — introduced only in this dialog.
    expect(DETAIL_SOURCE.split("styles.reviewActionGroup").length - 1).toBe(1);
    const group = DETAIL_SOURCE.match(/reviewActionGroup[\s\S]*?<\/div>/)?.[0] ?? "";
    // Exactly one confirm action lives inside the group; no second action, no Cancel.
    expect(group).toContain("styles.primaryButton");
    expect(group).not.toContain("styles.secondaryButton");
    expect(group).not.toContain("styles.ghostButton");
    // CSS anchors the cluster to the right, even if it ever wraps.
    expect(CSS).toMatch(/\.reviewActionGroup\s*\{[^}]*margin-left:\s*auto/s);
  });

  it("scopes every restyle under .reviewCard so shared modal classes are untouched", () => {
    // The compact overrides target the review card only…
    for (const scoped of [".reviewCard .panelTitle", ".reviewCard .reviewGrid dd", ".reviewCard .modalActions"]) {
      expect(CSS).toContain(scoped);
    }
    // …and the shared bases keep their original values.
    expect(CSS).toMatch(/\.panelTitle\s*\{[^}]*font-size:\s*1\.12rem/s);
    expect(CSS).toMatch(/\.modalActions\s*\{[^}]*justify-content:\s*flex-end/s);
  });

  it("uses a compact, non-chunky type scale for the dialog", () => {
    expect(CSS).toMatch(/\.reviewCard \.panelTitle\s*\{[^}]*font-size:\s*1\.1rem/s);
    // Stat numbers stay a clear metric, not a loud 40px+ headline.
    const number = CSS.match(/\.reviewCard \.reviewGrid dd\s*\{[^}]*\}/s)?.[0] ?? "";
    const numberSize = Number.parseFloat(number.match(/font-size:\s*([\d.]+)rem/)?.[1] ?? "99");
    expect(numberSize).toBeLessThanOrEqual(1.5);
    expect(number).toContain("font-weight: 700");
    // Footer buttons are a comfortable, tappable size (not the compact scale).
    expect(CSS).toMatch(/\.reviewCard \.modalActions \.primaryButton\s*\{[^}]*font-size:\s*1rem/s);
  });

  it("stacks the footer full-width on mobile without adding horizontal overflow", () => {
    const mobile = CSS.match(/@media \(max-width: 640px\)\s*\{[\s\S]*?\n\}/)?.[0] ?? "";
    expect(mobile).toMatch(/\.reviewCard \.modalActions\s*\{[^}]*flex-direction:\s*column-reverse/s);
    expect(mobile).toMatch(/\.reviewActionGroup\s*\{[^}]*flex-direction:\s*column-reverse/s);
    expect(mobile).toContain("width: 100%");
    // The review card itself never introduces a min-width / overflow-x rule.
    const card = CSS.match(/\.reviewCard\s*\{[^}]*\}/s)?.[0] ?? "";
    expect(card).not.toMatch(/overflow-x|min-width:\s*[1-9]/);
  });
});

// ---------------------------------------------------------------------------
// Selection import actions — one compact floating dock owns status, select-all,
// and utilities. There is no inline banner competing with the table.
// ---------------------------------------------------------------------------

describe("selection import actions UX", () => {
  const dock = DETAIL_SOURCE.slice(
    DETAIL_SOURCE.indexOf("function FloatingSelectionDock("),
    DETAIL_SOURCE.indexOf("function PeopleTable(")
  );

  it("renders no dock at zero and preserves the last count only for the exit animation", () => {
    expect(dock).toContain("const [mounted, setMounted] = useState(selectedCount > 0)");
    expect(dock).toMatch(/if \(!mounted\) \{\s*return null;/);
    expect(dock).toContain("{displayedCount} selected");
    expect(dock).toContain("styles.bulkSelectionCheck");
    expect(dock).not.toContain("All matching");
    expect(DETAIL_SOURCE).not.toContain("function SelectAllMatchingBanner(");
    expect(DETAIL_SOURCE).not.toContain("styles.selectAllBanner");
    expect(DETAIL_SOURCE).not.toContain("styles.bulkToolbar");
  });

  it("labels the dock actions simply: Export / Import / Clear", () => {
    expect(dock).toContain("<span>Export</span>");
    expect(dock).toContain("<span>Import</span>");
    expect(dock).toContain(">\n          Clear\n");
    expect(dock).toContain('aria-label="Clear selection"');
    expect(dock).not.toContain("Download Excel");
    expect(dock).not.toContain("Review import");
    expect(DETAIL_SOURCE).not.toContain("<span>Add to Imports</span>");
  });

  it("wires the dock Export/Import buttons to the existing review dialogs", () => {
    expect(dock).toContain("onClick={onDownload}");
    expect(dock).toContain("onClick={onImport}");
    expect(DETAIL_SOURCE).toContain('onDownload={() => openReviewDialog("download")}');
    expect(DETAIL_SOURCE).toContain('onImport={() => openReviewDialog("import")}');
  });

  it("keeps Clear selection wired and animates the dock out before unmounting", () => {
    expect(dock).toContain("onClick={onClear}");
    expect(dock).toContain("styles.bulkClearButton");
    expect(dock).toContain("setExiting(true)");
    expect(dock).toContain("setMounted(false)");
    expect(dock).toContain("}, 200)");
  });

  it("renders Select N as a text-only accessible action and removes it for ALL_MATCHING", () => {
    const selectAction = dock.slice(
      dock.indexOf("{selectAllTotal !== null && ("),
      dock.indexOf("<div className={styles.selectionDockActions}>")
    );
    expect(dock).toContain("{selectAllTotal !== null && (");
    expect(dock).toContain("className={styles.selectAllButton}");
    expect(dock).toContain('type="button"');
    expect(dock).toContain("onClick={onSelectAll}");
    expect(dock).toContain("Select {selectAllTotal}");
    expect(dock).toContain("Select all ${selectAllTotal} matching people");
    expect(selectAction).not.toMatch(/<(Check|Download|FileSpreadsheet)\b/);
    expect(dock).not.toContain("Select all {selectAllTotal}");
    expect(DETAIL_SOURCE).toContain("selectAllTotal={canSelectAllMatching ? peopleTotal : null}");
  });

  it("uses one intrinsic fixed bottom-centered glass surface instead of an inline panel", () => {
    const dockRule = CSS.match(/\.selectionDock\s*\{[^}]*\}/s)?.[0] ?? "";
    expect(dockRule).toContain("position: fixed");
    expect(dockRule).toContain("left: 50%");
    expect(dockRule).toContain("transform: translateX(-50%)");
    expect(dockRule).toContain("width: max-content");
    expect(dockRule).toContain("border-radius: 999px");
    expect(dockRule).toContain("backdrop-filter: blur(16px)");
    expect(dockRule).toContain("border: 1px solid var(--line)");
    expect(CSS).not.toContain(".bulkToolbar");
    expect(CSS).not.toContain(".noticeBanner");
    expect(CSS).not.toContain(".selectAllBanner");
  });

  it("gives every dock action deliberate breathing room without breaking mobile fit", () => {
    const dockRule = CSS.match(/\.selectionDock\s*\{[^}]*\}/s)?.[0] ?? "";
    const actionsRule = CSS.match(/\.selectionDockActions\s*\{[^}]*\}/s)?.[0] ?? "";
    const mobile = CSS.match(/@media \(max-width: 640px\)\s*\{[\s\S]*?\n\}/)?.[0] ?? "";
    expect(dockRule).toContain("gap: 0.9rem");
    expect(dockRule).toContain("padding: 0.55rem 0.8rem");
    expect(actionsRule).toContain("gap: 0.75rem");
    expect(mobile).toContain("column-gap: 0.55rem");
  });

  it("uses compact pill actions with clear keyboard focus", () => {
    const rule = CSS.match(/\.selectAllButton\s*\{[^}]*\}/s)?.[0] ?? "";
    expect(rule).toContain("var(--accent-strong)");
    expect(rule).toContain("border-radius: 999px");
    expect(rule).not.toContain("text-decoration: underline");
    expect(CSS).toMatch(/\.selectAllButton:focus-visible\s*\{[^}]*box-shadow/s);
    expect(CSS).toMatch(/\.bulkActionButton,[\s\S]*?\.bulkClearButton\s*\{[^}]*border-radius:\s*999px/s);
  });

  it("adds conditional safe-area breathing room and reduced-motion support", () => {
    expect(DETAIL_SOURCE).toContain("selectedCount > 0 ? styles.peopleSectionWithSelectionDock");
    expect(CSS).toMatch(/\.peopleSectionWithSelectionDock\s*\{[^}]*env\(safe-area-inset-bottom\)/s);
    expect(CSS).toMatch(/\.selectionDock\s*\{[^}]*env\(safe-area-inset-bottom\)/s);
    expect(CSS).toMatch(/@media \(prefers-reduced-motion: reduce\)[\s\S]*?\.selectionDock[\s\S]*?animation:\s*none/s);
  });

  it("uses dedicated compact utility buttons rather than page-level CTA styles", () => {
    expect(dock).toContain("styles.bulkActionButton");
    expect(dock).not.toContain("styles.secondaryButton");
    expect(dock).not.toContain("styles.ghostButton");
  });
});

it("renders an explicit name-unavailable label instead of an empty People cell", () => {
  expect(DETAIL_SOURCE).toContain('const displayName = person.fullName.trim() || "Name unavailable"');
  expect(DETAIL_SOURCE).toContain('className={styles.personName} title={displayName}');
  expect(DETAIL_SOURCE).toContain('label={`Select ${displayName}`}');
  expect(DETAIL_SOURCE).toContain('aria-label={`LinkedIn note for ${displayName}`}');
});

describe("email format panel rendered states", () => {
  const company: CompanyDetail = {
    id: "company-1",
    name: "Example",
    normalizedName: "example",
    officialDomain: "example.com",
    officialWebsiteDomain: "example.com",
    officialWebsite: "https://example.com",
    linkedinUrl: null,
    domainConfidence: "HIGH",
    emailDomain: "mail.example.com",
    emailDomainConfidence: "MEDIUM",
    emailDomainEvidence: [{
      emailDomain: "mail.example.com", sourceUrl: "https://example.com/formats",
      sourceName: "Public format page", sourceType: "public_format_page",
      observedPattern: "first_last", percentage: 60, confidence: "MEDIUM", observedAt: null
    }],
    emailPattern: "first_last",
    patternConfidence: "HIGH",
    emailFormatReason: null,
    emailFormatDiscoveredAt: "2026-12-08T12:00:00Z",
    emailFormatDiscoveryStatus: "FOUND",
    emailFormatDiscoveryReason: null,
    emailFormatDiscoveryAt: null,
    peopleCount: 10,
    emailStatusCounts: [{ status: "INFERRED_MEDIUM", count: 6 }, { status: "INVALID", count: 4 }],
    patternEvidence: [{
      pattern: "first_last", emailDomain: "mail.example.com", sourceUrl: null,
      sourceName: "Second public source", sourceType: "public_format_page",
      percentage: 60, confidence: "HIGH", observedAt: null
    }],
    positions: [],
    searches: []
  };

  const props: ComponentProps<typeof EmailFormatPanel> = {
    company, loading: false, refreshingFormat: false, actionMode: "none",
    formatSourceUrl: "", manualEmailDomain: "", manualEmailPattern: "first_last", manualConfidence: "MEDIUM",
    onFormatSourceUrlChange: vi.fn(), onSelectMode: vi.fn(), onCloseEditor: vi.fn(),
    onManualEmailDomainChange: vi.fn(), onManualEmailPatternChange: vi.fn(), onManualConfidenceChange: vi.fn(),
    onRefreshEmailFormat: vi.fn(), onDiscoverEmailFormat: vi.fn(), onManualEmailFormat: vi.fn()
  };

  const render = (overrides: Partial<typeof props> = {}) =>
    renderToStaticMarkup(createElement(EmailFormatPanel, { ...props, ...overrides }));

  it("renders independent real confidence levels, website difference and source cards", () => {
    const html = render();
    expect(html).toContain("mail.example.com");
    expect(html).toContain("first_last");
    expect(html).toContain("Different from website");
    expect(html).toContain('data-confidence="MEDIUM"');
    expect(html).toContain('data-confidence="HIGH"');
    expect(html).toContain('href="https://example.com/formats"');
    expect(html).toContain("Second public source");
    expect(html).toContain("2 sources agree");
    expect(html).toContain("Inferred · not verified");
    expect(html).toContain("Refresh with AI");
  });

  it("keeps unknown formats and limited evidence honest", () => {
    const html = render({ company: {
      ...company, emailDomain: null, emailPattern: null, patternConfidence: "UNAVAILABLE",
      emailDomainConfidence: "UNAVAILABLE", emailDomainEvidence: [], patternEvidence: [],
      emailFormatDiscoveredAt: null, emailFormatDiscoveryStatus: "NO_EVIDENCE",
      emailStatusCounts: []
    } });
    expect(html).toContain("Limited evidence · review before sending");
    expect(html).toContain("No public email-format evidence was found.");
    expect(html).toContain("Find with AI");
    expect(html).not.toContain("Inferred · not verified");
    expect(html).not.toContain("Last checked");
  });

  it("renders only the active editor and keeps correction actions disabled during refresh", () => {
    const source = render({ actionMode: "source-url" });
    expect(source).toContain("Parse a public source");
    expect(source).not.toContain("Set the format manually");
    const manual = render({ actionMode: "manual-fix" });
    expect(manual).toContain("Set the format manually");
    expect(manual).not.toContain("Parse a public source");
    const running = render({ actionMode: "ai-refresh", refreshingFormat: true });
    expect(running).toContain("Refreshing… checking public email-format sources.");
    expect(running.match(/disabled=""/g)).toHaveLength(3);
  });
});
