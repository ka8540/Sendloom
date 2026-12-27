import { Minus, Plus, Reply } from "lucide-react";
import { MIN_FOLLOW_UP_DAYS, MAX_FOLLOW_UP_DAYS } from "@/lib/follow-up-delay";
import styles from "./follow-up-timer.module.css";

type TimerProps = {
  enabled: boolean;
  setEnabled: (enabled: boolean) => void;
  days: number;
  setDays: (days: number) => void;
};

export function FollowTimer({ enabled, setEnabled, days, setDays }: TimerProps) {
  return (
    <section className={styles.ft} aria-label="Follow-up timing">
      <div className={styles.ftHead}>
        <div className={styles.ftMark}>
          <Reply size={19} />
        </div>
        <div className={styles.ftTitle}>
          <strong aria-live="polite" aria-atomic="true">
            {enabled ? (
              <>
                Follow up after{" "}
                <b>
                  {days} {days === 1 ? "day" : "days"}
                </b>
              </>
            ) : (
              "Follow-up"
            )}
          </strong>
          <span>{enabled ? "Only if there’s no reply." : "Send the original email only."}</span>
        </div>
        {enabled && (
          <div
            className={styles.actions}
            role="group"
            aria-label={`Adjust delay from ${MIN_FOLLOW_UP_DAYS} to ${MAX_FOLLOW_UP_DAYS} days`}
          >
            <button
              type="button"
              title="One day earlier"
              aria-label="One day earlier"
              disabled={days <= MIN_FOLLOW_UP_DAYS}
              onClick={() => setDays(days - 1)}
            >
              <Minus size={16} />
            </button>
            <button
              type="button"
              title="One day later"
              aria-label="One day later"
              disabled={days >= MAX_FOLLOW_UP_DAYS}
              onClick={() => setDays(days + 1)}
            >
              <Plus size={16} />
            </button>
          </div>
        )}
        <button
          type="button"
          className={styles.ftSwitch}
          role="switch"
          aria-label="Automatic follow-up"
          aria-checked={enabled}
          onClick={() => setEnabled(!enabled)}
        >
          <span />
        </button>
      </div>
    </section>
  );
}
