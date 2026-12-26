"use client";

import { AppConfirmDialog } from "@/components/app-confirm-dialog";
import { Reply } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { FollowUpSummary } from "@/services/follow-ups";
import styles from "./follow-up-panel.module.css";

type Props = {
  campaignId: string;
  runId: string;
  preview: boolean;
  scheduled: boolean;
  available: boolean;
  paused: boolean;
};

function summaryText(state: FollowUpSummary | null) {
  if (!state) return "Reply in the original Gmail conversation. We skip anyone who replied or couldn’t receive the first email.";
  if (!state.scheduled) return state.count
    ? "From " + state.from + " · Up to " + state.count + (state.count === 1 ? " recipient" : " recipients")
    : "No eligible recipients. Only confirmed sends without a reply can receive a follow-up.";
  return [
    state.sent + " sent", state.pending + " pending",
    state.sending && state.sending + " sending", state.skipped && state.skipped + " skipped",
    state.failed && state.failed + " failed", state.unconfirmed && state.unconfirmed + " unconfirmed",
    state.cancelled && state.cancelled + " cancelled"
  ].filter(Boolean).join(" · ");
}

export function FollowUpPanel({ campaignId, runId, scheduled, available, paused, preview }: Props) {
  const [summary, setSummary] = useState<FollowUpSummary | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [body, setBody] = useState("");
  const [time, setTime] = useState("");
  const [later, setLater] = useState(false);
  const [previewActive, setPreviewActive] = useState(false);
  const [startOpen, setStartOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [review, setReview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const base = "/api/campaigns/" + encodeURIComponent(campaignId) + "/follow-up";
  const endpoint = base + "?runId=" + encodeURIComponent(runId);

  const load = useCallback(async () => {
    const response = await fetch(endpoint, { cache: "no-store" });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Couldn’t check the follow-up.");
    setSummary(data);
    setError("");
  }, [endpoint]);

  const active = summary?.scheduled && (summary.pending > 0 || summary.sending > 0);
  const loaded = Boolean(summary);
  const canPreview = preview && available && !paused && active;
  const running = Boolean(canPreview && previewActive);

  // Existing plans require an explicit opt-in. A passive visit or reload only
  // reads counts. Serialize ticks so a slow Gmail check can't build a backlog.
  useEffect(() => {
    if (busy || (!scheduled && !active)) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      if (stopped) return;
      if (!document.hidden || !loaded) {
        try {
          const response = running
            ? await fetch(base + "/preview", {
                method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ runId })
              })
            : await fetch(endpoint, { cache: "no-store" });
          if (!response.ok) throw new Error();
          const next: FollowUpSummary = await response.json();
          if (stopped) return;
          setSummary(next);
          if (!next.scheduled || (!next.pending && !next.sending)) setPreviewActive(false);
        } catch {
          if (stopped) return;
          if (running) setPreviewActive(false);
          setError(running ? "Preview delivery interrupted. Check the counts before resuming."
            : "Couldn’t refresh the follow-up. Reload to check its status.");
        }
      }
      if (!stopped) timer = setTimeout(tick, 15000);
    };
    if ((!loaded && scheduled) || running) void tick();
    else if (active && !paused) timer = setTimeout(tick, 15000);
    return () => { stopped = true; clearTimeout(timer); };
  }, [active, base, busy, endpoint, paused, runId, running, scheduled, loaded]);

  async function act(method: "GET" | "POST" | "DELETE") {
    setBusy(true);
    setError("");
    try {
      if (method !== "GET") {
        const result = await fetch(endpoint, {
          method,
          headers: { "Content-Type": "application/json" },
          body: method === "POST" ? JSON.stringify({
            runId, body: body.trim(), scheduledFor: later ? new Date(time).toISOString() : null
          }) : undefined
        });
        if (!result.ok) throw new Error((await result.json()).error || "Couldn’t update the follow-up.");
        setPreviewActive(preview && method === "POST");
        setConfirmOpen(false);
        setReview(false);
        setExpanded(false);
      }
      await load();
      if (method === "GET") setExpanded(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Refresh to check the follow-up.");
    } finally {
      setBusy(false);
    }
  }

  const blocked = paused ? "Follow-ups are paused with this sequence." : "Wait for the current run to finish.";
  return (
    <section className={"card " + styles.panel} aria-label="Sequence follow-up">
      <div className={styles.row}>
        <span className={styles.icon}><Reply size={21} aria-hidden="true" /></span>
        <div className={styles.description} aria-live="polite">
          <h2>Follow-up</h2>
          <p>{scheduled && !summary ? "Checking delivery status…" : !available && !summary?.scheduled ? blocked : summaryText(summary)}</p>
        </div>
        {(available || scheduled || summary?.scheduled) && (
          <button className="button secondary" type="button" disabled={busy} aria-expanded={expanded}
            onClick={() => {
              if (expanded) { setExpanded(false); setReview(false); setError(""); }
              else void act("GET");
            }}>
            {expanded ? "Close" : scheduled || summary?.scheduled ? "View follow-up" : "Add follow-up"}
          </button>
        )}
      </div>
      {canPreview && (
        <div className={styles.row}>
          <p className={styles.description}>
            {running
              ? "Preview delivery is active. Keep this tab visible until all pending replies are processed. Gmail limits still apply."
              : "Preview needs this tab open to process scheduled replies. Starting delivery sends real email when due."}
          </p>
          {!running && <button type="button" className="button secondary" disabled={busy}
            onClick={() => { setError(""); setStartOpen(true); }}>Start preview delivery</button>}
        </div>
      )}
      {expanded && summary?.scheduled && (
        <div className={styles.editor}>
          <p>Scheduled for {new Date(summary.scheduledFor).toLocaleString()}</p>
          <div className={styles.preview}>{summary.body}</div>
          {active && !available && <p>{blocked}</p>}
          {summary.skipped > 0 && <p>Skipped recipients were no longer eligible or their conversation changed.</p>}
          {summary.failed > 0 && <p>Some Gmail checks or sends failed. Check the sender connection.</p>}
          {summary.unconfirmed > 0 && <p>Check Gmail Sent for unconfirmed messages. Sendloom won’t retry them automatically.</p>}
          {summary.pending > 0 && <button className="button secondary" type="button" disabled={busy}
            onClick={() => setConfirmOpen(true)}>
            Cancel pending follow-ups
          </button>}
        </div>
      )}
      {expanded && available && summary && !summary.scheduled && summary.count > 0 && (
        <form className={styles.editor} onSubmit={event => {
          event.preventDefault();
          if (!review) { setReview(true); setError(""); }
          else void act("POST");
        }}>
          {review ? (
            <>
              <div className={styles.preview}>{body.trim()}</div>
              {preview && <p>Confirming sends real email when due. Keep this preview tab visible. After a reload, choose Start preview delivery to resume.</p>}
              <p>{later ? "Start on " + new Date(time).toLocaleString() : summary.minimum ? "Start after " + summary.minimum + " minutes" : "Start now"} · Gmail limits apply. You can cancel pending replies, but you can’t edit this message after confirming.</p>
            </>
          ) : (
            <>
              <label className="field">Message
                <textarea required rows={4} maxLength={5000} value={body} onChange={e => setBody(e.target.value)}
                  placeholder="Hi, just following up on my previous email. Have you had a chance to take a look?" />
              </label>
              <div className={styles.timing}>
                <label className="field">Send time
                  <select value={later ? "later" : "now"} onChange={e => setLater(e.target.value === "later")}>
                    <option value="now">{summary.minimum ? "After " + summary.minimum + " minutes" : "As soon as possible"}</option>
                    <option value="later">Choose a date and time</option>
                  </select>
                </label>
                {later && <label className="field">Local time · {Intl.DateTimeFormat().resolvedOptions().timeZone}
                  <input type="datetime-local" required value={time} onChange={e => setTime(e.target.value)} />
                </label>}
              </div>
              <p>One follow-up per run. Each reply keeps its original subject and goes only to that recipient. We recheck Gmail before sending.</p>
            </>
          )}
          <div className={styles.actions}>
            {review && <button disabled={busy} type="button" className="button secondary" onClick={() => setReview(false)}>Edit</button>}
            <button className="button" type="submit" disabled={busy || !body.trim()}>
              {busy ? "Saving…" : !review ? "Review follow-up" : later || summary.minimum ? "Schedule follow-up" : "Send follow-up"}
            </button>
          </div>
        </form>
      )}
      {error && !confirmOpen && <p role="alert">{error}</p>}
      <AppConfirmDialog
        open={Boolean(startOpen && canPreview)}
        title="Start preview delivery?"
        description="This will send real email to eligible recipients in this run when due. It uses the existing queue and skips replies already sent. Keep this tab visible."
        confirmLabel="Start delivery"
        onConfirm={() => { setStartOpen(false); setPreviewActive(true); }}
        onCancel={() => setStartOpen(false)}
      />
      <AppConfirmDialog
        open={confirmOpen}
        title="Cancel pending follow-ups?"
        description="Messages already sending cannot be recalled. You won’t be able to add another follow-up to this run."
        cancelLabel="Keep scheduled"
        confirmLabel="Cancel pending follow-ups"
        loadingLabel="Cancelling…"
        destructive
        loading={busy}
        error={error}
        onConfirm={() => void act("DELETE")}
        onCancel={() => { if (!busy) setConfirmOpen(false); }}
      />
    </section>
  );
}
