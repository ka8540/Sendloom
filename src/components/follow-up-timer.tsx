import { Check, Reply } from "lucide-react";
import { dayChoices } from "@/lib/follow-up-delay";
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
          <Reply size={18} />
        </div>
        <div className={styles.ftTitle}>
          <strong>Follow-up timing</strong>
          <span>{enabled ? "Only if there’s no reply" : "Off · Send the original email only"}</span>
        </div>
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
      {enabled && (
        <div className={styles.choices} role="group" aria-label="Days after each original email">
          {dayChoices.map(([value, label]) => (
            <button key={value} type="button" aria-pressed={days === value} onClick={() => setDays(value)}>
              {days === value && <Check size={15} aria-hidden="true" />}
              {label} days
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
