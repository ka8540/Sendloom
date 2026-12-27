import type { SequenceStage } from "@/lib/sequence-dashboard";
import type { FollowUpStatus } from "@prisma/client";

type Counts = Partial<Record<FollowUpStatus, number>>;

type DeliveryGroup = {
  runId: string;
  status: FollowUpStatus;
  _count: number;
  _min: { dueAt: Date | null };
};

export function groupFollowUpCounts(rows: DeliveryGroup[]) {
  const runs = new Map<string, Counts>();
  for (const row of rows) {
    const counts = runs.get(row.runId) ?? {};
    counts[row.status] = row._count;
    runs.set(row.runId, counts);
  }
  return runs;
}

// A completed original no longer triggers the live run refresher. Sleep until
// the next scheduled reply, then refresh at most twice a minute while due.
export function followUpRefreshDelay(rows: DeliveryGroup[], blocked: Set<string>, now: number) {
  let next = Infinity;
  for (const row of rows) {
    if (blocked.has(row.runId)) continue;
    if (row.status === "SUBMITTING") return 30_000;
    if (row.status === "PENDING" && row._min.dueAt) {
      next = Math.min(next, row._min.dueAt.getTime());
    }
  }
  if (!Number.isFinite(next)) return null;
  return Math.min(2_147_483_647, Math.max(30_000, next - now));
}

export function initialStage(status: string, percent: number): SequenceStage {
  switch (status) {
    case "COMPLETED": return { percent, label: "Finished", tone: "finished" };
    case "FAILED": return { percent, label: "Failed", tone: "warning" };
    case "CANCELLED": return { percent, label: "Cancelled", tone: "inactive" };
    case "PAUSED": return { percent, label: "Paused", tone: "paused" };
    case "RUNNING": return { percent, label: "Sending", tone: "active" };
    case "WAITING_FOR_SLOT": return { percent, label: "Waiting", tone: "waiting" };
    case "DRAFT": return { percent, label: "Draft", tone: "waiting" };
    default: return { percent, label: "Scheduled", tone: "waiting" };
  }
}

// Only confirmed originals can acquire follow-up deliveries. The denominator is
// this run's own delivery records, never the size of the imported list.
export function followUpStage(status: string, counts: Counts = {}): SequenceStage {
  const { PENDING = 0, SUBMITTING = 0, SENT = 0, SKIPPED = 0, FAILED = 0, UNCONFIRMED = 0, CANCELLED = 0 } = counts;
  const processed = SENT + SKIPPED + FAILED + UNCONFIRMED + CANCELLED;
  const total = processed + PENDING + SUBMITTING;
  const pending = PENDING + SUBMITTING > 0;
  const percent = total ? Math.min(pending ? 99 : 100, Math.round(100 * processed / total)) : 0;

  if (status === "CANCELLED" && (pending || !total)) return { percent, label: "Cancelled", tone: "inactive" };
  if (status === "PAUSED" && (pending || !total)) return { percent, label: "Paused", tone: "paused" };
  if (UNCONFIRMED || FAILED) return { percent, label: "Needs attention", tone: "warning" };
  if (SUBMITTING || (pending && processed)) return { percent, label: "In progress", tone: "active" };
  if (pending) return { percent, label: "Scheduled", tone: "waiting" };
  if (CANCELLED) return { percent, label: "Cancelled", tone: "inactive" };
  if (total && SKIPPED === total) return { percent, label: "Skipped", tone: "inactive" };
  if (SENT) return { percent, label: "Finished", tone: "finished" };
  if (status === "COMPLETED" || status === "FAILED") {
    return { percent, label: "No eligible recipients", tone: "inactive" };
  }
  return { percent, label: "Waiting", tone: "waiting" };
}
