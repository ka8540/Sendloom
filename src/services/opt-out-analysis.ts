import type { AnalysisRange } from "@/lib/analysis";
import { enumerateAnalysisDateKeys, formatAnalysisDateKey, instantToAnalysisDateKey } from "@/lib/analysis-timezone";
import type { AnalysisOptOutsResponse } from "@/lib/analysis-types";
import { prisma } from "@/lib/db";

type Row = AnalysisOptOutsResponse["sequences"][number];

export async function getOptOutAnalysis(userId: string, range: AnalysisRange): Promise<AnalysisOptOutsResponse> {
  const { from, to, timeZone, days, label, start, endExclusive, previousStart } = range;
  const period = { gte: start, lt: endExclusive };
  const [events, volumes, skipped] = await Promise.all([
    prisma.suppression.findMany({
      where: { userId, optedOutAt: { gte: previousStart, lt: endExclusive } },
      select: { optedOutAt: true, optOutCampaignId: true, optOutKind: true }
    }),
    prisma.sendLedger.groupBy({
      by: ["campaignId"],
      where: { userId, sentAt: period, messageId: { not: null }, campaignId: { not: null } },
      _count: { _all: true }
    }),
    prisma.followUpDelivery.count({
      where: { followUp: { userId }, status: "SKIPPED", reason: "UNSUBSCRIBED", updatedAt: period }
    })
  ]);

  const rows = new Map<string, Row>();
  function sequence(id: string) {
    let row = rows.get(id);
    if (!row) {
      row = { id, name: "Deleted sequence", sent: 0, total: 0, initial: 0, followUp: 0, unknown: 0 };
      rows.set(id, row);
    }
    return row;
  }

  let sent = 0;
  for (const volume of volumes) {
    if (!volume.campaignId) continue;
    sequence(volume.campaignId).sent = volume._count._all;
    sent += volume._count._all;
  }

  const totals = { initial: 0, followUp: 0, unknown: 0, total: 0, previous: 0 };
  const daily = new Map<string, number>();
  for (const event of events) {
    if (!event.optedOutAt) continue;
    const key = instantToAnalysisDateKey(event.optedOutAt, timeZone);
    daily.set(key, (daily.get(key) ?? 0) + 1);
    if (event.optedOutAt < start) {
      totals.previous++;
      continue;
    }
    const field = event.optOutKind === "INITIAL" ? "initial" : event.optOutKind === "FOLLOW_UP" ? "followUp" : "unknown";
    totals[field]++;
    totals.total++;
    if (event.optOutCampaignId) {
      const row = sequence(event.optOutCampaignId);
      row[field]++;
      row.total++;
    }
  }

  if (rows.size) {
    const campaigns = await prisma.campaign.findMany({
      where: { userId, id: { in: [...rows.keys()] } }, select: { id: true, name: true }
    });
    for (const campaign of campaigns) sequence(campaign.id).name = campaign.name;
  }

  const dates = enumerateAnalysisDateKeys(
    instantToAnalysisDateKey(previousStart, timeZone), instantToAnalysisDateKey(endExclusive, timeZone)
  );
  const trends = dates.slice(days).map((date, i) => ({
    date, previousDate: dates[i],
    label: formatAnalysisDateKey(date, timeZone, { month: "short", day: "numeric" }),
    current: daily.get(date) ?? 0, previous: daily.get(dates[i]) ?? 0
  }));

  return {
    page: "opt-outs", range: { from, to, timeZone, days, label }, generatedAt: new Date().toISOString(),
    hasData: Boolean(sent || totals.total || totals.previous || skipped),
    ...totals, trends, sequences: [...rows.values()].sort((a, b) => b.total - a.total || b.sent - a.sent),
    metrics: [
      { key: "opt-outs", label: "Opt-outs", value: totals.total, format: "number", detail: "Unique addresses",
        info: "First recorded unsubscribe per address in this workspace during this period.", icon: "unopened", tone: "purple" },
      { key: "rate", label: "Opt-out rate", value: sent ? 100 * totals.total / sent : 0,
        unavailable: !sent, format: "percent", detail: "Of emails sent",
        info: "Opt-outs recorded during this period divided by emails sent in it. Some requests may come from older emails.",
        icon: "trend", tone: "blue" },
      { key: "skipped", label: "Follow-ups skipped", value: skipped, format: "number", detail: "Due to opt-outs",
        info: "Pending follow-ups skipped when a recipient opted out. Other skip reasons are excluded.", icon: "reply", tone: "green" },
      { key: "sent", label: "Emails sent", value: sent, format: "number", detail: "Including follow-ups",
        info: "Sequence messages accepted by Gmail in this period, including follow-ups.", icon: "send", tone: "orange" }
    ]
  };
}
