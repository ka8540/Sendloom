import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MetricStrip } from "@/components/analysis/analysis-workspace";
import type { AnalysisMetric } from "@/lib/analysis-types";

function metric(key: string, label: string, value: number): AnalysisMetric {
  return { key, label, value, format: "number", detail: label, info: label, tone: "green", icon: "check" };
}

const metrics = [
  metric("successful", "Successful sends", 172),
  metric("retryable", "Retryable issues", 0),
  metric("permanent", "Application issues", 0),
  metric("external-rejections", "External rejections", 37),
  metric("pauses", "Safety pauses", 3)
];

describe("Analysis metric strip", () => {
  it("renders only the four headline Reliability metrics without changing the source data", () => {
    const html = renderToStaticMarkup(createElement(MetricStrip, { data: { page: "reliability", metrics } }));

    expect(html.match(/<article\b/g)).toHaveLength(4);
    for (const item of metrics.slice(0, 4)) {
      expect(html).toContain(item.label);
    }
    expect(html).not.toContain("Safety pauses");
    expect(metrics).toHaveLength(5);
    expect(metrics[4]).toMatchObject({ key: "pauses", value: 3 });
  });

  it("does not filter metrics on other Analysis pages", () => {
    const html = renderToStaticMarkup(createElement(MetricStrip, { data: { page: "overview", metrics } }));

    expect(html.match(/<article\b/g)).toHaveLength(5);
    expect(html).toContain("Safety pauses");
  });
});
