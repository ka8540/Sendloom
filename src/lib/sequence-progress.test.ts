import { describe, expect, it } from "vitest";
import { followUpRefreshDelay, followUpStage, groupFollowUpCounts, initialStage } from "./sequence-progress";

const rows = [
  { runId: "first", status: "SENT", _count: 12, _min: { dueAt: new Date(0) } },
  { runId: "first", status: "PENDING", _count: 8, _min: { dueAt: new Date(90_000) } },
  { runId: "second", status: "PENDING", _count: 3, _min: { dueAt: new Date(60_000) } }
] as const;

describe("sequence progress strips", () => {
  it("keeps runs separate and uses only that run's follow-up recipients", () => {
    const counts = groupFollowUpCounts([...rows]);
    expect(initialStage("COMPLETED", 100)).toMatchObject({ percent: 100, label: "Finished" });
    expect(followUpStage("COMPLETED", counts.get("first"))).toMatchObject({ percent: 60, label: "In progress" });
    expect(followUpStage("COMPLETED", counts.get("second"))).toMatchObject({ percent: 0, label: "Scheduled" });
  });

  it("distinguishes a plan waiting for originals from a finished run with nobody eligible", () => {
    expect(followUpStage("RUNNING")).toMatchObject({ percent: 0, label: "Waiting" });
    expect(followUpStage("COMPLETED")).toMatchObject({ percent: 0, label: "No eligible recipients" });
  });

  it("tracks successful originals even when the original run failed", () => {
    expect(initialStage("FAILED", 80).tone).toBe("warning");
    expect(followUpStage("FAILED", { SENT: 4 })).toMatchObject({ percent: 100, label: "Finished" });
  });

  it("does not round unfinished deliveries up to 100%", () => {
    expect(followUpStage("COMPLETED", { SENT: 999, SUBMITTING: 1 })).toMatchObject({ percent: 99, tone: "active" });
  });

  it("distinguishes paused work from a completed reply", () => {
    expect(followUpStage("PAUSED", { SENT: 1, PENDING: 3 })).toMatchObject({ percent: 25, label: "Paused" });
    expect(followUpStage("PAUSED", { SENT: 4 }).label).toBe("Finished");
  });

  it("counts terminal outcomes without displaying unsuccessful batches as sent", () => {
    expect(followUpStage("COMPLETED", { SKIPPED: 3 })).toMatchObject({ percent: 100, label: "Skipped" });
    expect(followUpStage("COMPLETED", { CANCELLED: 3 }).label).toBe("Cancelled");
    expect(followUpStage("COMPLETED", { SENT: 1, FAILED: 2 }).tone).toBe("warning");
    expect(followUpStage("COMPLETED", { UNCONFIRMED: 1 }).tone).toBe("warning");
    expect(followUpStage("COMPLETED", { SENT: 1, SKIPPED: 1, PENDING: 2 }).percent).toBe(50);
  });

  it("waits until the earliest active follow-up and stops refreshing for blocked or finished runs", () => {
    expect(followUpRefreshDelay([...rows], new Set(), 0)).toBe(60_000);
    expect(followUpRefreshDelay([...rows], new Set(["second"]), 0)).toBe(90_000);
    expect(followUpRefreshDelay([...rows], new Set(), 100_000)).toBe(30_000);
    expect(followUpRefreshDelay([...rows], new Set(["first", "second"]), 0)).toBeNull();
    expect(followUpRefreshDelay([rows[0]], new Set(), 0)).toBeNull();
  });
});
