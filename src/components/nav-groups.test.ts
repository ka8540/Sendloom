import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { AppNav } from "./nav";

vi.mock("next/navigation", () => ({
  usePathname: () => "/analysis/engagement",
  useRouter: () => ({})
}));

describe("workspace sidebar groups", () => {
  it("places headings before their links and preserves the active Analysis view", () => {
    const markup = renderToStaticMarkup(createElement(AppNav));
    const nav = markup.match(/<nav\b[^>]*>(.*?)<\/nav>/s)?.[1] ?? "";
    const labels = Array.from(nav.matchAll(/<(?:h2 class="nav-group-title"|span)>([^<]+)<\//g), match => match[1]);
    expect(labels).toEqual([
      "Workspace", "Overview", "Discover",
      "Outreach", "Imports", "Templates", "Sequences",
      "Reports", "Analysis"
    ]);
    expect(nav).toContain('aria-expanded="true"');
    expect(nav).toContain('Back to menu</span>');
    expect(nav).toContain('<h2 class="nav-analysis-heading">Analysis</h2>');
    const reports = Array.from(nav.matchAll(/href="(\/analysis[^"]*)"/g), match => match[1]);
    expect(reports).toEqual([
      "/analysis", "/analysis/engagement", "/analysis/sequences", "/analysis/reliability", "/analysis/senders"
    ]);
    expect(nav).toMatch(/<a [^>]*aria-current="page"[^>]*>.*?Engagement<\/a>/);
  });

  it("keeps collapsed navigation icon-only with a direct Analysis link", () => {
    const markup = renderToStaticMarkup(createElement(AppNav, { initialCollapsed: true }));
    expect(markup).not.toContain("nav-group-title");
    expect(markup).toContain('href="/analysis"');
    expect(markup).not.toContain("nav-analysis-toggle");
  });

  it("leaves the admin navigation ungrouped", () => {
    const markup = renderToStaticMarkup(createElement(AppNav, { isAdmin: true }));
    expect(markup).toContain('aria-label="Admin navigation"');
    expect(markup).not.toContain("nav-group-title");
  });
});
