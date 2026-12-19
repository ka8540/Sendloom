import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  row: { id: "job", status: "PENDING", updatedAt: new Date("2026-12-17T12:00:00Z"), metadata: {} } as any,
  updateMany: vi.fn()
}));
vi.mock("@/lib/db", () => ({ prisma: { recipientJob: { updateMany: state.updateMany } } }));
import { claimRecipientSubmission } from "@/services/campaigns";
import { isManuallyRetriableFailedJob } from "@/lib/retry-eligibility";

beforeEach(() => {
  state.row = { id: "job", status: "PENDING", updatedAt: new Date("2026-12-17T12:00:00Z"), metadata: {} };
  state.updateMany.mockImplementation(async ({ where, data }) => {
    if (state.row.id !== where.id || !where.status.in.includes(state.row.status) || state.row.updatedAt.getTime() !== where.updatedAt.getTime()) return { count: 0 };
    state.row = { ...state.row, ...data, updatedAt: new Date("2026-12-17T12:00:01Z") };
    return { count: 1 };
  });
});

describe("durable submission claim", () => {
  it("permits one submission across stale worker snapshots and blocks unexpected retries", async () => {
    const snapshot = { ...state.row };
    const results = await Promise.all([
      claimRecipientSubmission(snapshot, "<one@example.com>"),
      claimRecipientSubmission(snapshot, "<two@example.com>")
    ]);
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(state.row).toMatchObject({
      status: "FAILED", metadata: {
        rfcMessageId: "<one@example.com>", failureCode: "DELIVERY_UNCONFIRMED",
        deliveryClassification: { disposition: "Delivery unconfirmed", retry: "NEVER" }
      }
    });
    expect(isManuallyRetriableFailedJob(state.row)).toBe(false);
    expect(await claimRecipientSubmission(state.row, "<retry@example.com>")).toBe(false);
  });
});
