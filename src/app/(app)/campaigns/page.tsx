import { effectiveRecipientStatus } from "@/lib/delivery-classification";
import Link from "next/link";
import { after } from "next/server";
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  MailCheck,
  Plus,
  Reply,
  Send,
  ShieldCheck
} from "lucide-react";

import { ActiveRunRefresher } from "@/components/active-run-refresher";
import { ErrorToastOnMount } from "@/components/error-toast-provider";
import { WorkspacePageHeader } from "@/components/workspace-page-header";
import { requireOperatorUser } from "@/lib/auth";
import {
  getConfirmedSendsLast24h,
  listCampaignIdsWithConfirmedSendsSince,
  ROLLING_WINDOW_MS
} from "@/lib/daily-send-limit";
import { prisma } from "@/lib/db";
import {
  buildSequenceAttentionItems,
  countSequenceFilters,
  type SequenceListItem
} from "@/lib/sequence-dashboard";
import {
  buildSequenceDashboardReturnTo,
  buildSequenceDetailHref,
  SEQUENCE_DASHBOARD_QUERY_KEYS
} from "@/lib/sequence-dashboard-url";
import { followUpRefreshDelay, followUpStage, groupFollowUpCounts, initialStage } from "@/lib/sequence-progress";
import { processPendingCampaignWork } from "@/services/campaigns";
import { SequenceDashboard } from "./sequence-dashboard";
import styles from "./page.module.css";

function getSearchParam(
  searchParams: Record<string, string | string[] | undefined>,
  key: string
) {
  const value = searchParams[key];
  return Array.isArray(value) ? value[0] : value;
}

function getDeliveredCount(run?: {
  sentCount?: number | null;
  openedCount?: number | null;
  clickedCount?: number | null;
} | null) {
  return (run?.sentCount ?? 0) + (run?.openedCount ?? 0) + (run?.clickedCount ?? 0);
}

// Skipped recipients (SUPPRESSED — invalid addresses, unsubscribes, blocks)
// are deliberate exclusions, not delivery issues, so they never count toward
// the Health "issues" number. Only failed/invalid sends do.
function getIssueCount(run?: {
  failedCount?: number | null;
  invalidCount?: number | null;
} | null) {
  return run?.failedCount ?? 0;
}

function getProcessedCount(run?: {
  sentCount?: number | null;
  openedCount?: number | null;
  clickedCount?: number | null;
  failedCount?: number | null;
  suppressedCount?: number | null;
  invalidCount?: number | null;
} | null) {
  return getDeliveredCount(run) + getIssueCount(run) + (run?.suppressedCount ?? 0) + (run?.invalidCount ?? 0);
}

function hasKnownRunMetrics(
  run:
    | {
        status?: string | null;
        totalRecipients?: number | null;
      }
    | null
    | undefined,
  processedCount: number
) {
  if (!run || !run.totalRecipients || run.totalRecipients <= 0) {
    return false;
  }

  return !["QUEUED", "WAITING_FOR_SLOT", "RUNNING"].includes(run.status ?? "") || processedCount > 0;
}

function getPercent(value: number, total: number) {
  if (total <= 0) {
    return 0;
  }

  return Math.min(100, Math.max(0, Math.round((value / total) * 100)));
}

const ACTIVE_RUN_STATUSES = new Set(["QUEUED", "WAITING_FOR_SLOT", "RUNNING", "PAUSED"]);
const COMPLETED_RUN_STATUSES = new Set(["COMPLETED", "FAILED", "CANCELLED"]);
const HEALTH_PANEL_VISIBLE_LIMIT = 2;

type RunSummary = {
  followUp: { runId: string } | null;
  id: string;
  status: string;
  totalRecipients: number;
  sentCount: number | null;
  openedCount: number | null;
  clickedCount: number | null;
  failedCount: number | null;
  suppressedCount: number | null;
  invalidCount: number | null;
  repliedCount: number | null;
  updatedAt: Date;
  scheduledFor: Date | null;
};

function selectDisplayRun(runs: RunSummary[]): { run: RunSummary | null; isFromPreviousRun: boolean } {
  const activeRun = runs.find((r) => ACTIVE_RUN_STATUSES.has(r.status)) ?? null;
  const completedRun = runs.find((r) => COMPLETED_RUN_STATUSES.has(r.status)) ?? null;

  if (!activeRun) {
    return { run: completedRun, isFromPreviousRun: false };
  }

  // If the active run has no processed recipients yet and a previous completed run exists,
  // show the completed run's metrics while indicating the next run is queued/scheduled.
  const activeProcessed =
    (activeRun.sentCount ?? 0) +
    (activeRun.openedCount ?? 0) +
    (activeRun.clickedCount ?? 0) +
    (activeRun.failedCount ?? 0) +
    (activeRun.suppressedCount ?? 0) +
    (activeRun.invalidCount ?? 0);

  if (activeProcessed === 0 && completedRun) {
    return { run: completedRun, isFromPreviousRun: true };
  }

  return { run: activeRun, isFromPreviousRun: false };
}

const countFormatter = new Intl.NumberFormat("en-US");

export default async function CampaignsPage({
  searchParams
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireOperatorUser();
  const resolvedSearchParams = searchParams ? await searchParams : {};
  const gmailStatus = getSearchParam(resolvedSearchParams, "gmail");
  const gmailError = getSearchParam(resolvedSearchParams, "gmail_error");
  const dashboardSearchParams = new URLSearchParams();
  for (const key of SEQUENCE_DASHBOARD_QUERY_KEYS) {
    const value = getSearchParam(resolvedSearchParams, key);
    if (value) {
      dashboardSearchParams.set(key, value);
    }
  }
  const dashboardReturnTo = buildSequenceDashboardReturnTo(
    "/campaigns",
    dashboardSearchParams
  );
  const sendWindowStart = new Date(Date.now() - ROLLING_WINDOW_MS);
  const [campaigns, repliesCount, scheduledRunCount, campaignIdsSentLast24h, confirmedSends] = await Promise.all([
    prisma.campaign.findMany({
      where: { userId: user.id },
      orderBy: { updatedAt: "desc" },
      include: {
        import: {
          select: {
            fileName: true,
            rowCount: true
          }
        },
        template: {
          select: {
            name: true
          }
        },
        senderProfile: {
          select: {
            name: true,
            fromEmail: true
          }
        },
        runs: {
          orderBy: { createdAt: "desc" },
          take: 2,
          include: { followUp: { select: { runId: true } } }
        }
      }
    }),
    prisma.inboundReply.count({ where: { senderProfile: { userId: user.id } } }),
    prisma.campaignRun.count({
      where: {
        campaign: { userId: user.id },
        status: { in: ["QUEUED", "WAITING_FOR_SLOT"] }
      }
    }),
    // Same confirmed-send source as the Sent (24h) metric, so the "Sent in
    // last 24h" filter can never contradict the number that links to it.
    listCampaignIdsWithConfirmedSendsSince({ userId: user.id }, sendWindowStart),
    getConfirmedSendsLast24h({ userId: user.id })
  ]);

  if (
    campaigns.some(
      (campaign) =>
        campaign.status === "RUNNING" ||
        campaign.runs.some((run) => ["QUEUED", "WAITING_FOR_SLOT", "RUNNING"].includes(run.status))
    )
  ) {
    after(async () => {
      await processPendingCampaignWork({
        maxDurationMs: 20_000
      });
    });
  }

  const hasLiveActivity =
    campaigns.some(
      (campaign) =>
        campaign.status === "RUNNING" ||
        campaign.status === "WAITING_FOR_SLOT" ||
        campaign.runs.some(
          (run) => ["QUEUED", "RUNNING"].includes(run.status) && Boolean(run.executionSlotClaimedAt)
        )
    );

  // Determine which run to show metrics from for each campaign.
  // If the latest run is queued/unstarted and a previous completed run exists, show that instead.
  // The dashboard filters, searches, and paginates these plain items client-side,
  // so moving between pages or states never re-renders the route.
  const campaignDisplayRuns = new Map(
    campaigns.map((campaign) => [campaign.id, selectDisplayRun(campaign.runs)])
  );

  const latestRunIds = campaigns.flatMap((campaign) => {
    const { run } = campaignDisplayRuns.get(campaign.id)!;
    return run ? [run.id] : [];
  });
  const followUpRunIds = Array.from(campaignDisplayRuns.values()).flatMap(({ run }) =>
    run?.followUp ? [run.id] : []
  );
  const [latestRunCountRows, followUpRows] = await Promise.all([
    latestRunIds.length ? prisma.recipientJob.groupBy({
      by: ["campaignRunId", "status"],
      where: { campaignRunId: { in: latestRunIds } },
      _count: true
    }) : [],
    followUpRunIds.length ? prisma.followUpDelivery.groupBy({
      by: ["runId", "status"],
      where: { runId: { in: followUpRunIds } },
      _min: { dueAt: true },
      _count: true
    }) : []
  ]);
  const followUpCounts = groupFollowUpCounts(followUpRows);
  const latestRunCounts = new Map<string, Record<string, number>>();

  for (const row of latestRunCountRows) {
    const counts = latestRunCounts.get(row.campaignRunId) ?? {};
    counts[row.status] = row._count;
    latestRunCounts.set(row.campaignRunId, counts);
  }

  const exceptionalJobs = latestRunIds.length ? await prisma.recipientJob.findMany({
    where: { campaignRunId: { in: latestRunIds }, OR: [
      { status: { in: ["FAILED", "INVALID", "BOUNCED", "SUPPRESSED"] } },
      { status: { in: ["SENT", "OPENED"] }, metadata: { path: ["failureCode"], equals: "HARD_BOUNCE_RECIPIENT" } }
    ] },
    select: { campaignRunId: true, status: true, metadata: true, lastError: true }
  }) : [];
  for (const job of exceptionalJobs) {
    const effective = effectiveRecipientStatus(job);
    if (effective === job.status) continue;
    const counts = latestRunCounts.get(job.campaignRunId);
    if (!counts) continue;
    counts[job.status] = Math.max(0, (counts[job.status] ?? 0) - 1);
    counts[effective] = (counts[effective] ?? 0) + 1;
  }

  const blockedFollowUpRuns = new Set<string>();
  const sequenceItems: SequenceListItem[] = campaigns.map((campaign) => {
    const latestRun = campaign.runs[0] ?? null;
    const { run: displayRun } = campaignDisplayRuns.get(campaign.id)!;
    const displayRunCountsByStatus = displayRun ? latestRunCounts.get(displayRun.id) : null;
    const displayRunSnapshot = displayRun
      ? {
          ...displayRun,
          sentCount: displayRunCountsByStatus ? (displayRunCountsByStatus.SENT ?? 0) : displayRun.sentCount,
          openedCount: displayRunCountsByStatus ? (displayRunCountsByStatus.OPENED ?? 0) : displayRun.openedCount,
          clickedCount: displayRunCountsByStatus ? (displayRunCountsByStatus.CLICKED ?? 0) : displayRun.clickedCount,
          failedCount: displayRunCountsByStatus ? (displayRunCountsByStatus.FAILED ?? 0) : displayRun.failedCount,
          suppressedCount: displayRunCountsByStatus
            ? (displayRunCountsByStatus.SUPPRESSED ?? 0)
            : displayRun.suppressedCount,
          invalidCount: displayRunCountsByStatus ? (displayRunCountsByStatus.INVALID ?? 0) : displayRun.invalidCount
        }
      : null;
    const deliveredCount = getDeliveredCount(displayRunSnapshot);
    const processedCount = getProcessedCount(displayRunSnapshot);
    const runMetricsKnown = hasKnownRunMetrics(displayRunSnapshot, processedCount);

    const progressPercent = displayRunSnapshot
      ? getPercent(processedCount, displayRunSnapshot.totalRecipients)
      : 0;
    const status = displayRun?.status ?? campaign.status;
    const followUpStatus = campaign.status === "PAUSED" || campaign.status === "CANCELLED" ? campaign.status : status;
    if (displayRun && (followUpStatus === "PAUSED" || followUpStatus === "CANCELLED")) {
      blockedFollowUpRuns.add(displayRun.id);
    }
    const snapshot = campaign.templateSnapshot as { followUp?: unknown } | null;
    const hasFollowUp = displayRun ? Boolean(displayRun.followUp) : Boolean(snapshot?.followUp);

    return {
      id: campaign.id,
      name: campaign.name,
      campaignStatus: campaign.status,
      latestRunStatus: latestRun?.status ?? null,
      listName: campaign.import.fileName,
      templateName: campaign.template.name,
      senderName: campaign.senderProfile.name,
      senderEmail: campaign.senderProfile.fromEmail,
      enrolledCount: displayRun?.totalRecipients ?? campaign.import.rowCount,
      healthPercent:
        runMetricsKnown && displayRunSnapshot
          ? getPercent(deliveredCount, displayRunSnapshot.totalRecipients)
          : null,
      progressPercent,
      stages: hasFollowUp ? {
        initial: initialStage(status, progressPercent),
        followUp: followUpStage(followUpStatus, displayRun ? followUpCounts.get(displayRun.id) : undefined)
      } : undefined,
      failedCount: displayRunSnapshot?.failedCount ?? 0,
      invalidCount: displayRunSnapshot?.invalidCount ?? 0,
      deliveredCount,
      // OPENED and CLICKED are exclusive recipient statuses, so opens = both.
      opensCount: (displayRunSnapshot?.openedCount ?? 0) + (displayRunSnapshot?.clickedCount ?? 0),
      repliedCount: displayRunSnapshot?.repliedCount ?? 0,
      sentLast24h: campaignIdsSentLast24h.has(campaign.id),
      createdAtIso: campaign.createdAt.toISOString(),
      updatedAtIso: campaign.updatedAt.toISOString()
    };
  });

  const refreshDelay = hasLiveActivity ? 4_000 : followUpRefreshDelay(followUpRows, blockedFollowUpRuns, Date.now());
  const filterCounts = countSequenceFilters(sequenceItems);
  const attentionItems = buildSequenceAttentionItems(sequenceItems);
  // Keep the health panel compact: at most 2 issue rows, regardless of how
  // many sequences need attention. The rest stay reachable via the Needs
  // attention filter below — this is a display cap, not a data change.
  const visibleAttentionItems = attentionItems.slice(0, HEALTH_PANEL_VISIBLE_LIMIT);
  const hiddenAttentionCount = attentionItems.length - visibleAttentionItems.length;

  const summaryCards = [
    {
      id: "active",
      label: "Active",
      value: countFormatter.format(filterCounts.active),
      unit: filterCounts.active === 1 ? "sequence" : "sequences",
      icon: <Send aria-hidden="true" />
    },
    {
      id: "replies",
      label: "Replies",
      value: countFormatter.format(repliesCount),
      unit: "received",
      icon: <Reply aria-hidden="true" />
    },
    {
      id: "sent",
      label: "Sent",
      value: confirmedSends.ledgerAvailable ? countFormatter.format(confirmedSends.count) : "—",
      unit: confirmedSends.ledgerAvailable ? "emails · last 24h" : "unavailable",
      icon: <MailCheck aria-hidden="true" />
    },
    {
      id: "scheduled",
      label: "Scheduled",
      value: countFormatter.format(scheduledRunCount),
      unit: scheduledRunCount === 1 ? "run queued" : "runs queued",
      icon: <CalendarClock aria-hidden="true" />
    }
  ];

  return (
    <div className={styles.page}>
      {refreshDelay !== null && <ActiveRunRefresher active intervalMs={refreshDelay} />}
      {gmailError ? <ErrorToastOnMount message={gmailError} title="Gmail connection failed" /> : null}
      {gmailStatus === "connected" ? (
        <div className={styles.flashNotice}>
          <CheckCircle2 aria-hidden="true" />
          <span>Gmail reconnected. You can use that sender again.</span>
        </div>
      ) : null}

      <WorkspacePageHeader
        title="Sequences"
        subtitle="Track delivery, replies, and runs that need attention."
        actions={
          <Link className="button" href="/campaigns/new">
            <Plus aria-hidden="true" />
            <span>New sequence</span>
          </Link>
        }
      />

      <section className={styles.overviewGrid} aria-label="Sequence overview">
        <dl className={styles.summaryCards}>
          {summaryCards.map((card) => (
            <div key={card.id} className={styles.summaryCard}>
              <dt>
                <span className={styles.summaryIcon}>{card.icon}</span>
                <span>{card.label}</span>
              </dt>
              <dd>
                <span className={styles.summaryValue}>{card.value}</span>
                <span className={styles.summaryUnit}>{card.unit}</span>
              </dd>
            </div>
          ))}
        </dl>

        <aside className={styles.healthPanel} aria-label="Sequences health">
          <div className={styles.healthHeading}>
            <h2>Sequences health</h2>
            {attentionItems.length ? (
              <span className={styles.healthCount}>{attentionItems.length}</span>
            ) : null}
          </div>

          {attentionItems.length ? (
            <ul className={styles.healthList}>
              {visibleAttentionItems.map((entry) => (
                <li key={entry.id} className={styles.healthItem} data-severity={entry.severity}>
                  <div className={styles.healthItemBody}>
                    <strong>
                      {entry.name} — {entry.title}
                    </strong>
                    <p>{entry.detail}</p>
                  </div>
                  <div className={styles.healthItemFooter}>
                    <Link
                      className={styles.healthReviewLink}
                      href={buildSequenceDetailHref(entry.id, dashboardReturnTo)}
                    >
                      Review sequence
                    </Link>
                    <span className={styles.healthSeverity} data-severity={entry.severity}>
                      <AlertTriangle aria-hidden="true" />
                      {entry.severity === "critical" ? "Critical" : "Warning"}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <div className={styles.healthAllClear}>
              <ShieldCheck aria-hidden="true" />
              <div>
                <strong>All clear</strong>
                <p>No sequences need attention right now.</p>
              </div>
            </div>
          )}

          {hiddenAttentionCount > 0 ? (
            <p className={styles.healthMore}>
              +{hiddenAttentionCount} more under the Needs attention filter below.
            </p>
          ) : null}
        </aside>
      </section>

      <SequenceDashboard items={sequenceItems} />
    </div>
  );
}
