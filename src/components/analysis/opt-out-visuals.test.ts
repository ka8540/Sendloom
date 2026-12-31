import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SequenceBreakdown } from "./opt-out-visuals";

function sequence(name: string, sent: number, initial: number, followUp = 0) {
  return { id: name, name, sent, initial, followUp, unknown: 0, total: initial + followUp };
}

function render(sequences: ReturnType<typeof sequence>[], byRate: boolean, query = "", page = 1) {
  return renderToStaticMarkup(createElement(SequenceBreakdown, {
    data: { sequences, unknown: 0 }, byRate, query, page, onPageChange: () => {}
  }));
}

describe("Opt-outs by sequence", () => {
  it("paginates 22 sequences in rank order with two rows on the last page", () => {
    const rows = Array.from({ length: 22 }, (_, i) => sequence(`Team ${i}`, 100, i));
    const pages = [1, 2, 3, 4, 5].map(page => render(rows, false, "", page));
    const names = pages.map(html => Array.from(html.matchAll(/<th scope="row">([^<]+)<\/th>/g), m => m[1]));
    expect(names.map(page => page.length)).toEqual([5, 5, 5, 5, 2]);
    expect(names.flat()).toEqual(rows.map(row => row.name).reverse());
    expect(pages[0]).toContain(">1/5</span>");
    expect(pages[0]).toContain('aria-label="Previous page" disabled');
    expect(pages[1]).not.toContain("disabled");
    expect(pages[4]).toContain(">5/5</span>");
    expect(pages[4]).toContain('aria-label="Next page" disabled');
    expect(pages.join("")).not.toMatch(/Show all|Show fewer|>Page /);
  });

  it("filters and ranks all matches before paging, even when results shrink", () => {
    const rows = Array.from({ length: 10 }, (_, i) => sequence(`Team ${i}`, 100 - i, 1));
    rows.unshift(sequence("Other", 1, 1));
    const last = render(rows, true, "team", 5);
    expect(last).toContain(">2/2</span>");
    expect(last).toMatch(/Team 4.*Team 0/);
    expect(last).not.toMatch(/Other|Team 5/);
    expect(last).toContain("width:1%");
    expect(render(rows.slice(0, 5), false)).not.toContain("<nav");
    expect(render(rows, false, "other")).not.toContain("<nav");
    expect(render(rows, false, "missing")).toContain("No sequences match");
  });

  it("changes the scale and highlighted metric even when both sorts agree", () => {
    const rows = [sequence("Test", 4, 1), sequence("Other", 8, 0)];
    const count = render(rows, false);
    const rate = render(rows, true);
    expect(count).toContain('aria-sort="descending">Opt-outs');
    expect(count).toContain("width:100%");
    expect(rate).toContain('aria-sort="descending">Rate');
    expect(rate).toContain("Opt-out rate (0–100%)");
    expect(rate).toContain("width:25%");
    expect(rate).toContain("Initial email 25.00%");
  });

  it("ranks by the selected metric and uses all sends for each source", () => {
    const rows = [sequence("Small", 8, 1, 1), sequence("Large", 100, 4)];
    expect(render(rows, false)).toMatch(/Large.*Small/);
    const rate = render(rows, true);
    expect(rate).toMatch(/Small.*Large/);
    expect(rate.match(/width:12.5%/g)).toHaveLength(2);
    expect(rate).toContain("width:4%");
  });

  it("labels smaller scales and preserves them when the highest rate is filtered out", () => {
    const rows = [sequence("A", 200, 1), sequence("B", 20, 1)];
    expect(render(rows.slice(0, 1), true)).toContain("Opt-out rate (0–1%)");
    const filtered = render(rows, true, "A");
    expect(filtered).toContain("Opt-out rate (0–10%)");
    expect(filtered).toContain("width:5%");
  });

  it("keeps zero-send rates unavailable and scales older opt-outs consistently during search", () => {
    const rows = [sequence("None", 0, 3), sequence("Older", 2, 3), sequence("Current", 4, 1)];
    const rate = render(rows, true);
    expect(rate).toMatch(/Older.*Current.*None/);
    expect(rate).toContain("Rate unavailable without sends");
    expect(rate).toContain("150.00%");
    expect(rate).toContain("width:75%");
    expect(render(rows, true, " curr ")).toContain("width:12.5%");
    expect(render(rows, false, "curr")).toContain("Initial email 1, Follow-up 0");
  });
});
