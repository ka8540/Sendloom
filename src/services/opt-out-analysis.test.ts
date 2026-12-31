import { beforeEach, expect, it, vi } from "vitest";
import { normalizeAnalysisDateRange } from "@/lib/analysis";
import { buildAnalysisCsv } from "@/lib/analysis-export";
import { getOptOutAnalysis } from "./opt-out-analysis";

const db = vi.hoisted(() => ({
  suppression: { findMany: vi.fn() },
  sendLedger: { groupBy: vi.fn() },
  followUpDelivery: { count: vi.fn() },
  campaign: { findMany: vi.fn() }
}));
vi.mock("@/lib/db", () => ({ prisma: db }));

const now = new Date("2026-12-30T12:00:00Z");
const range = normalizeAnalysisDateRange({}, now, "America/Phoenix");
beforeEach(() => {
  vi.clearAllMocks();
  db.suppression.findMany.mockResolvedValue([]);
  db.sendLedger.groupBy.mockResolvedValue([]);
  db.followUpDelivery.count.mockResolvedValue(0);
});

it("aligns local days, compares the preceding period and scopes every data source", async () => {
  db.suppression.findMany.mockResolvedValue([
    { optedOutAt: new Date(range.start.getTime() - 1), optOutCampaignId: "a", optOutKind: "INITIAL" },
    { optedOutAt: range.start, optOutCampaignId: "a", optOutKind: "FOLLOW_UP" },
    { optedOutAt: now, optOutCampaignId: "a", optOutKind: "INITIAL" },
    { optedOutAt: now, optOutCampaignId: "deleted", optOutKind: null }
  ]);
  db.sendLedger.groupBy.mockResolvedValue([{ campaignId: "a", _count: { _all: 150 } }]);
  db.followUpDelivery.count.mockResolvedValue(5);
  db.campaign.findMany.mockResolvedValue([{ id: "a", name: "Engineering, US" }]);
  const report = await getOptOutAnalysis("owner", range);
  expect(report).toMatchObject({ total: 3, previous: 1, initial: 1, followUp: 1, unknown: 1 });
  expect(report.trends).toHaveLength(7);
  expect(report.trends[0]).toMatchObject({ current: 1, previous: 0 });
  expect(report.trends[6]).toMatchObject({ current: 2, previous: 1 });
  expect(report.metrics.map(m => m.value)).toEqual([3, 2, 5, 150]);
  expect(report.sequences[1]).toMatchObject({ name: "Deleted sequence", sent: 0, unknown: 1 });
  expect(buildAnalysisCsv(report)).toContain('"Engineering, US",150,2,1,1,0,1.33%');
  expect(db.suppression.findMany.mock.calls[0][0].where).toEqual({
    userId: "owner", optedOutAt: { gte: range.previousStart, lt: range.endExclusive }
  });
  expect(db.sendLedger.groupBy.mock.calls[0][0].where).toMatchObject({
    userId: "owner", messageId: { not: null }, campaignId: { not: null }
  });
  expect(db.followUpDelivery.count.mock.calls[0][0].where).toMatchObject({
    followUp: { userId: "owner" }, status: "SKIPPED", reason: "UNSUBSCRIBED"
  });
  expect(db.campaign.findMany.mock.calls[0][0].where.userId).toBe("owner");
});

it("shows an unavailable rate for no sends and zero-fills the longer preset", async () => {
  const report = await getOptOutAnalysis("owner", normalizeAnalysisDateRange({ from: "2026-12-01", to: "2026-12-30" }, now));
  expect(report.trends).toHaveLength(30);
  expect(report.hasData).toBe(false);
  expect(report.metrics[1].unavailable).toBe(true);
  expect(buildAnalysisCsv(report)).toContain("Opt-out rate,—");
  expect(db.campaign.findMany).not.toHaveBeenCalled();
});
