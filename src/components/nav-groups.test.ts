import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { usePathname } from "next/navigation";
import { AppNav } from "./nav";

vi.mock("next/navigation", () => ({
  usePathname: vi.fn(() => "/analysis/engagement"),
  useRouter: () => ({})
}));

describe("workspace sidebar groups", () => {
  it("places headings before their links and preserves the active Analysis view", () => {
    const markup = renderToStaticMarkup(createElement(AppNav));
    const nav = markup.match(/<nav\b[^>]*>(.*?)<\/nav>/s)?.[1] ?? "";
    const labels = Array.from(nav.matchAll(/<(?:h2|span)\b[^>]*>([^<]+)<\//g), match => match[1]);
    expect(labels).toEqual([
      "Workspace", "Overview", "Discover",
      "Outreach", "Imports", "Templates", "Sequences",
      "Reports", "Analysis"
    ]);
    expect(nav).toContain('aria-expanded="true"');
    expect(nav).toContain('aria-controls="analysis-sidebar-navigation"');
    expect(nav).not.toContain('Back to menu');
    const reports = Array.from(nav.matchAll(/href="(\/analysis[^"]*)"/g), match => match[1]);
    expect(reports).toEqual([
      "/analysis", "/analysis/engagement", "/analysis/sequences", "/analysis/reliability", "/analysis/senders", "/analysis/opt-outs"
    ]);
    expect(nav).toMatch(/<a [^>]*aria-current="page"[^>]*>.*?Engagement<\/a>/);
  });

  it("opens Analysis and highlights only Opt-outs on a direct visit", () => {
    vi.mocked(usePathname).mockReturnValueOnce("/analysis/opt-outs");
    const markup = renderToStaticMarkup(createElement(AppNav));
    expect(markup).toContain('aria-expanded="true"');
    expect(markup.match(/aria-current="page"/g)).toHaveLength(1);
    expect(markup).toMatch(/<a [^>]*aria-current="page"[^>]*><span[^>]*><\/span>Opt-outs<\/a>/);
  });

  it("keeps collapsed navigation icon-only with a direct Analysis link", () => {
    const markup = renderToStaticMarkup(createElement(AppNav, { initialCollapsed: true }));
    expect(markup).not.toContain("nav-group-title");
    expect(markup).toContain('href="/analysis"');
    expect(markup).not.toContain("nav-analysis-toggle");
  });

  it("uses the same six distinct decorative icons with and without labels", () => {
    function icons(initialCollapsed: boolean) {
      const html = renderToStaticMarkup(createElement(AppNav, { initialCollapsed }));
      return html.match(/<svg class="workspace-nav-icon"[^>]*>.*?<\/svg>/g) ?? [];
    }
    const expanded = icons(false);
    expect(expanded).toHaveLength(6);
    expect(new Set(expanded).size).toBe(6);
    for (const icon of expanded) {
      expect(icon).toContain('aria-hidden="true"');
      expect(icon).toContain('stroke="currentColor"');
    }
    expect(icons(true)).toEqual(expanded);
  });

  it("leaves the admin navigation ungrouped", () => {
    const markup = renderToStaticMarkup(createElement(AppNav, { isAdmin: true }));
    expect(markup).toContain('aria-label="Admin navigation"');
    expect(markup).not.toContain("workspace-nav-icon");
    expect(markup).not.toContain("nav-group-title");
  });
});
