"use client";

import { Check, ChevronsUpDown, Clock, Plus } from "lucide-react";
import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";

import { LocalDateTime } from "@/components/local-date-time";
import type { DailySendWindow } from "@/lib/daily-send-limit";
import styles from "./overview-command-center.module.css";

export type SendWindowSender = {
  senderProfileId: string;
  senderEmail: string;
  senderName: string;
  connected: boolean;
  window: DailySendWindow;
};

type SendTone = "ok" | "near" | "blocked" | "paused";

export function resolveSendTone(window: DailySendWindow): SendTone {
  if (!window.ledgerAvailable) return "paused";
  if (window.isBlocked) return "blocked";
  if (window.limit > 0 && window.quotaUsedLast24h >= Math.max(1, Math.floor(window.limit * 0.8))) return "near";
  return "ok";
}

const SEND_STATUS_LABEL: Record<SendTone, string> = {
  ok: "Healthy",
  near: "Near limit",
  blocked: "Blocked",
  paused: "Unavailable"
};

// The Google mark already used by the app's sign-in screens — reused verbatim
// so the sender row carries the real brand asset, not a generic mail glyph.
function GoogleIcon() {
  return (
    <svg viewBox="0 0 18 18" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
      <path
        d="M17.64 9.2c0-.64-.06-1.25-.17-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.25h2.9c1.7-1.56 2.7-3.86 2.7-6.61Z"
        fill="#4285F4"
      />
      <path
        d="M9 18c2.43 0 4.47-.8 5.96-2.19l-2.9-2.25c-.8.54-1.84.86-3.06.86-2.35 0-4.35-1.58-5.06-3.71H.96v2.32A8.99 8.99 0 0 0 9 18Z"
        fill="#34A853"
      />
      <path
        d="M3.94 10.71A5.4 5.4 0 0 1 3.66 9c0-.6.1-1.18.28-1.71V4.97H.96A9 9 0 0 0 0 9c0 1.45.35 2.82.96 4.03l2.98-2.32Z"
        fill="#FBBC04"
      />
      <path
        d="M9 3.58c1.32 0 2.5.45 3.43 1.33l2.57-2.57C13.46.9 11.42 0 9 0A8.99 8.99 0 0 0 .96 4.97l2.98 2.32C4.65 5.16 6.65 3.58 9 3.58Z"
        fill="#EA4335"
      />
    </svg>
  );
}

/** Only a connected sender can own the displayed window. */
export function resolveSelectedSender(senders: SendWindowSender[], senderProfileId: string | null) {
  const connected = senders.filter((sender) => sender.connected);
  return connected.find((sender) => sender.senderProfileId === senderProfileId) ?? connected[0] ?? null;
}

export function sendWindowPreferenceKey(userId: string) {
  return `sendloom:overview:gmail-sender:${userId}`;
}

export function getQuotaPresentation(window: DailySendWindow) {
  const tone = resolveSendTone(window);
  const usedPercent = window.limit > 0
    ? Math.max(0, Math.min(100, (window.quotaUsedLast24h / window.limit) * 100))
    : 0;
  // The server only supplies resetAt when blocked. Otherwise, the next slot
  // becomes available 24 hours after the oldest chargeable submission.
  const oldest = window.oldestCountedSubmissionAt
    ? new Date(window.oldestCountedSubmissionAt).getTime()
    : NaN;
  const nextReset = window.resetAt ?? (Number.isFinite(oldest)
    ? new Date(oldest + 24 * 60 * 60 * 1000).toISOString()
    : null);
  return { tone, usedPercent, nextReset };
}

function SenderIdentity({ sender, showIcon = true }: { sender: SendWindowSender; showIcon?: boolean }) {
  return (
    <>
      {showIcon && <span className={styles.sendSenderIcon} aria-hidden="true"><GoogleIcon /></span>}
      <span className={styles.sendSenderIdentity}>
        <span className={styles.sendSenderName} title={sender.senderName || sender.senderEmail}>{sender.senderName || sender.senderEmail}</span>
        <span className={styles.sendSenderEmail} title={sender.senderEmail}>{sender.senderEmail}</span>
      </span>
    </>
  );
}

function getMenuPosition(trigger: HTMLElement): CSSProperties {
  const rect = trigger.getBoundingClientRect();
  const gutter = 12;
  const gap = 6;
  const viewportWidth = document.documentElement.clientWidth || window.innerWidth;
  const viewportHeight = window.innerHeight;
  const width = Math.min(rect.width, viewportWidth - gutter * 2);
  const left = Math.max(gutter, Math.min(rect.right - width, viewportWidth - width - gutter));
  const below = viewportHeight - rect.bottom - gutter - gap;
  const above = rect.top - gutter - gap;
  const opensAbove = below < 220 && above > below;
  return {
    left, width,
    maxHeight: Math.max(0, Math.min(336, opensAbove ? above : below)),
    ...(opensAbove ? { bottom: viewportHeight - rect.top + gap } : { top: rect.bottom + gap })
  };
}

function SenderSelector({
  senders, selected, onSelect
}: {
  senders: SendWindowSender[];
  selected: SendWindowSender;
  onSelect: (id: string) => void;
}) {
  const listId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<CSSProperties | null>(null);
  const [activeId, setActiveId] = useState(selected.senderProfileId);
  const multiple = senders.length > 1;
  const open = multiple && position !== null;
  const activeIndex = Math.max(0, senders.findIndex((sender) => sender.senderProfileId === activeId));
  const optionId = (index: number) => `${listId}-option-${index}`;

  function close(restoreFocus = false) {
    setPosition(null);
    if (restoreFocus) triggerRef.current?.focus();
  }

  function openMenu() {
    if (!triggerRef.current) return;
    setActiveId(selected.senderProfileId);
    setPosition(getMenuPosition(triggerRef.current));
  }

  function selectSender(senderProfileId: string) {
    onSelect(senderProfileId);
    close(true);
  }

  useEffect(() => {
    if (!open) return;
    listRef.current?.focus({ preventScroll: true });

    const reposition = () => {
      const trigger = triggerRef.current;
      if (!trigger) return;
      const rect = trigger.getBoundingClientRect();
      if (rect.bottom <= 0 || rect.top >= window.innerHeight) {
        setPosition(null);
        return;
      }
      setPosition(getMenuPosition(trigger));
    };
    const outsidePointer = (event: PointerEvent) => {
      if (event.target instanceof Node &&
          !triggerRef.current?.contains(event.target) &&
          !listRef.current?.contains(event.target)) setPosition(null);
    };
    const outsideFocus = (event: FocusEvent) => {
      if (event.target instanceof Node &&
          !triggerRef.current?.contains(event.target) &&
          !listRef.current?.contains(event.target)) setPosition(null);
    };
    window.addEventListener("resize", reposition);
    window.addEventListener("scroll", reposition, true);
    document.addEventListener("pointerdown", outsidePointer);
    document.addEventListener("focusin", outsideFocus);
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(reposition) : null;
    if (triggerRef.current) observer?.observe(triggerRef.current);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", reposition);
      window.removeEventListener("scroll", reposition, true);
      document.removeEventListener("pointerdown", outsidePointer);
      document.removeEventListener("focusin", outsideFocus);
    };
  }, [open]);

  // A refresh can remove the active account or leave only one sender.
  useEffect(() => {
    if (!multiple) setPosition(null);
  }, [multiple]);

  useEffect(() => {
    if (!open) return;
    const list = listRef.current;
    const option = document.getElementById(optionId(activeIndex));
    if (!list || !option) return;
    const listRect = list.getBoundingClientRect();
    const optionRect = option.getBoundingClientRect();
    if (optionRect.bottom > listRect.bottom) list.scrollTop += optionRect.bottom - listRect.bottom;
    if (optionRect.top < listRect.top) list.scrollTop -= listRect.top - optionRect.top;
  }, [open, activeIndex, listId]);

  function onListKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    let nextIndex = activeIndex;
    switch (event.key) {
      case "ArrowDown": nextIndex = Math.min(senders.length - 1, activeIndex + 1); break;
      case "ArrowUp": nextIndex = Math.max(0, activeIndex - 1); break;
      case "Home": nextIndex = 0; break;
      case "End": nextIndex = senders.length - 1; break;
      case "Enter":
      case " ":
        event.preventDefault();
        selectSender(senders[activeIndex].senderProfileId);
        return;
      case "Escape":
        event.preventDefault();
        event.stopPropagation();
        close(true);
        return;
      case "Tab":
        // The portal is outside the trigger's DOM order. Return focus before
        // the browser performs its normal forward/backward Tab navigation.
        close(true);
        return;
      default: return;
    }
    event.preventDefault();
    setActiveId(senders[nextIndex].senderProfileId);
  }

  if (!multiple) return <div className={styles.sendSender}><SenderIdentity sender={selected} /></div>;

  return (
    <>
      <button
        ref={triggerRef}
        className={styles.sendSender}
        type="button"
        aria-label={`Choose Gmail account: ${selected.senderEmail}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        onClick={() => open ? close() : openMenu()}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            openMenu();
          }
        }}
      >
        <SenderIdentity sender={selected} />
        <ChevronsUpDown className={styles.sendSenderArrow} aria-hidden="true" />
      </button>
      {open && createPortal(
        <div
          id={listId}
          ref={listRef}
          className={styles.sendAccountMenu}
          style={position}
          role="listbox"
          aria-label="Connected Gmail accounts"
          aria-activedescendant={optionId(activeIndex)}
          tabIndex={-1}
          onKeyDown={onListKeyDown}
        >
          {senders.map((sender, index) => {
            const isSelected = sender.senderProfileId === selected.senderProfileId;
            const quota = sender.window;
            return (
              <div
                key={sender.senderProfileId}
                id={optionId(index)}
                className={styles.sendAccountOption}
                role="option"
                aria-selected={isSelected}
                data-active={index === activeIndex}
                onClick={() => selectSender(sender.senderProfileId)}
              >
                <span className={styles.sendAccountCheck} aria-hidden="true">
                  {isSelected && <Check />}
                </span>
                <SenderIdentity sender={sender} showIcon={false} />
                <span className={styles.sendAccountQuota} data-tone={resolveSendTone(quota)}>
                  {quota.ledgerAvailable ? (
                    <>
                      <strong>{quota.remaining.toLocaleString("en-US")} left</strong>
                      <span>{quota.quotaUsedLast24h.toLocaleString("en-US")} / {quota.limit.toLocaleString("en-US")} used</span>
                    </>
                  ) : <span>Tracking unavailable</span>}
                </span>
              </div>
            );
          })}
        </div>,
        document.body
      )}
    </>
  );
}

const METER_SEGMENTS = 38;

/** Each segment represents an equal fraction of the quota; the last occupied
 * segment is partially filled rather than rounding usage to a whole segment. */
export function getQuotaSegments(usedPercent: number) {
  return Array.from({ length: METER_SEGMENTS }, (_, index) =>
    Math.max(0, Math.min(100, usedPercent * METER_SEGMENTS - index * 100))
  );
}

function SelectedQuota({ window }: { window: DailySendWindow }) {
  const { tone, usedPercent, nextReset } = getQuotaPresentation(window);
  if (!window.ledgerAvailable) return (
    <div className={styles.sendQuota} aria-live="polite">
      <p className={styles.sendValue}>—</p>
      <p className={styles.sendUnit}>Tracking unavailable</p>
      <p className={styles.sendReset}>Quota usage cannot be verified right now. Check again later.</p>
    </div>
  );
  return (
    <div className={styles.sendQuota} aria-live="polite">
      <div className={styles.sendSplit}>
        <div className={styles.sendMetric}>
          <p className={styles.sendUnit}>Used · rolling 24h</p>
          <p className={styles.sendValue}>
            {window.quotaUsedLast24h.toLocaleString("en-US")}
            <span className={styles.sendValueOf}> / {window.limit.toLocaleString("en-US")}</span>
          </p>
        </div>
        <div className={styles.sendMetric} data-remaining data-tone={tone}>
          <p className={styles.sendUnit}>Remaining</p>
          <p className={styles.sendValue}>{window.remaining.toLocaleString("en-US")}</p>
        </div>
      </div>
      <div
        className={styles.sendMeter}
        data-tone={tone}
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={window.limit}
        aria-valuenow={Math.min(window.limit, window.quotaUsedLast24h)}
        aria-valuetext={`${window.quotaUsedLast24h.toLocaleString("en-US")} of ${window.limit.toLocaleString("en-US")} quota slots used`}
        aria-label="Gmail sending quota used"
      >
        {getQuotaSegments(usedPercent).map((fill, index) => (
          <span key={index} className={styles.sendMeterSegment} aria-hidden="true">
            <span className={styles.sendMeterFill} style={{ width: `${fill}%` }} />
          </span>
        ))}
      </div>
      <div className={styles.sendReset}>
        <Clock aria-hidden="true" />
        {nextReset ? (
          <>
            <span>{tone === "blocked" ? "Resumes" : "Next slot frees up"}</span>
            <LocalDateTime value={nextReset} variant="time" className={styles.sendResetTime} />
          </>
        ) : (
          <span>{window.quotaUsedLast24h === 0 ? "No chargeable submissions in the last 24 hours" : "Reset time unavailable"}</span>
        )}
      </div>
    </div>
  );
}

export function SendWindowCard({ userId, senders }: { userId: string; senders: SendWindowSender[] }) {
  // Remount preference state when the authenticated user changes.
  return <AccountSendWindow key={userId} userId={userId} senders={senders} />;
}

function AccountSendWindow({ userId, senders }: { userId: string; senders: SendWindowSender[] }) {
  const headingId = useId();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [restored, setRestored] = useState(false);
  const preferenceKey = sendWindowPreferenceKey(userId);
  const connected = senders.filter((sender) => sender.connected);
  const selected = resolveSelectedSender(connected, selectedId);
  const effectiveId = selected?.senderProfileId ?? null;
  const tone = selected ? resolveSendTone(selected.window) : null;

  useEffect(() => {
    try {
      setSelectedId(window.localStorage.getItem(preferenceKey));
    } catch {
      // Browser storage can be disabled. In-memory selection still works.
    }
    setRestored(true);
  }, [preferenceKey]);

  useEffect(() => {
    if (!restored) return;
    // Replace a disconnected/deleted preference with the current fallback.
    setSelectedId(effectiveId);
    try {
      if (effectiveId) window.localStorage.setItem(preferenceKey, effectiveId);
      else window.localStorage.removeItem(preferenceKey);
    } catch {
      // A privacy/storage restriction must not block the selector.
    }
  }, [effectiveId, preferenceKey, restored]);

  return (
    <section className={styles.sendCard} aria-labelledby={headingId} data-overview-tour="gmail-send-window">
      <div className={styles.sendHead}>
        <h2 id={headingId} className={styles.sideTitle}>Gmail send window</h2>
        {tone && <span className={styles.sendStatus} data-tone={tone} role="status">{SEND_STATUS_LABEL[tone]}</span>}
      </div>
      {selected ? (
        <>
          <SenderSelector senders={connected} selected={selected} onSelect={setSelectedId} />
          <SelectedQuota window={selected.window} />
        </>
      ) : (
        <div className={styles.sendEmpty}>
          <p>Connect a Gmail account to see its rolling sending capacity.</p>
          <a className={styles.sendConnect} href="/api/auth/google/connect?next=%2Fworkspace">
            <Plus aria-hidden="true" /> Connect Gmail
          </a>
        </div>
      )}
    </section>
  );
}
