"use client";

import { CheckCheck, CircleMinus, Clock3, Reply, ShieldCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { followUpTimingLabel } from "@/lib/follow-up-delay";
import type { FollowUpSummary } from "@/services/follow-ups";
import styles from "./follow-up-panel.module.css";

type Props = {
  campaignId: string;
  runId: string;
  initial: Extract<FollowUpSummary, { scheduled: true }>;
  paused: boolean;
  active: boolean;
};

export function FollowUpPanel({ campaignId, runId, initial, paused, active }: Props) {
  // Poll only for display after the original run stops refreshing. Viewing a
  // sequence never schedules a message or starts a delivery worker.
  const [update, setUpdate] = useState<typeof initial | null>(null);
  const data = active ? initial : (update ?? initial);
  const pending = data.pending + data.sending > 0;
  useEffect(() => {
    setUpdate(null);
  }, [initial]);
  useEffect(() => {
    if (paused || active || !pending) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        if (document.hidden) return;
        const response = await fetch(
          "/api/campaigns/" + encodeURIComponent(campaignId) + "/follow-up?runId=" + encodeURIComponent(runId),
          { signal: controller.signal, cache: "no-store" }
        );
        if (response.ok) {
          const summary: FollowUpSummary = await response.json();
          if (summary.scheduled && !controller.signal.aborted) setUpdate(summary);
        }
      } catch {
        // Keep the last known counts during a network interruption.
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(refresh, 15000);
      }
    }
    timer = setTimeout(refresh, 15000);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [active, paused, pending, campaignId, runId]);

  const issue = data.failed || data.unconfirmed;
  const status =
    paused && (active || pending)
      ? "Paused"
      : data.sending
        ? "Sending"
        : pending || active
          ? "Scheduled"
          : issue
            ? "Check delivery"
            : data.cancelled
              ? "Cancelled"
              : "Completed";
  const time = data.nextDue || data.lastSent;
  return (
    <section className={styles.card} aria-label="Follow-up">
      <header>
        <span className={styles.icon}>
          <Reply size={18} aria-hidden="true" />
        </span>
        <div>
          <h2>Follow-up</h2>
          <small>{data.delayMinutes && followUpTimingLabel(data.delayMinutes, data.sendTime, data.timeZone) + " · "}Same thread</small>
        </div>
        <strong className={styles.badge} data-done={status === "Completed"}>
          {status}
        </strong>
      </header>
      <div className={styles.copy}>
        <b>{data.templateName || "Follow-up message"}</b>
        <p>{data.body}</p>
      </div>
      <footer aria-live="polite">
        <span>
          <CheckCheck size={15} />
          <strong>{data.sent}</strong> sent
        </span>
        <span>
          <Clock3 size={15} />
          <strong>{data.pending}</strong> pending
        </span>
        <span>
          <CircleMinus size={15} />
          <strong>{data.skipped}</strong> skipped
        </span>
        {(["sending", "failed", "unconfirmed", "cancelled"] as const).map((key) =>
          data[key] ? (
            <span key={key}>
              <strong>{data[key]}</strong> {key}
            </span>
          ) : null
        )}
        <small suppressHydrationWarning>
          <ShieldCheck size={14} />
          {status === "Paused"
            ? "Sending on hold"
            : time
              ? (data.nextDue ? "Next due " : "Last sent ") +
                new Date(time).toLocaleString(undefined, {
                  month: "short",
                  day: "numeric",
                  hour: "numeric",
                  minute: "2-digit"
                })
              : "Stops on reply"}
        </small>
      </footer>
    </section>
  );
}
