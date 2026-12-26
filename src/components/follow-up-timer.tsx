import { Reply } from "lucide-react";
import { delayUnits } from "@/lib/follow-up-delay";
import styles from "./follow-up-timer.module.css";

type TimerProps = {
  enabled: boolean;
  setEnabled: (enabled: boolean) => void;
  clockUnit: number;
  setClockUnit: (index: number) => void;
  durations: number[];
  setDurations: (values: number[]) => void;
};
export function FollowTimer({
  enabled,
  setEnabled,
  clockUnit,
  setClockUnit,
  durations,
  setDurations
}: TimerProps) {
  const { marks, name } = delayUnits[clockUnit];
  const amount = durations[clockUnit];
  const duration = amount + " " + name.toLowerCase().slice(0, amount === 1 ? -1 : undefined);
  const max = marks[4],
    pct = (n: number) => ((n - 1) / (max - 1)) * 100 + "%";
  function update(n: number) {
    setDurations(durations.map((v, i) => (i === clockUnit ? n : v)));
  }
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
        <div className={styles.ftDelay}>
          <div className={styles.ftLine}>
            <div className={styles.ftValue}>
              <strong aria-live="polite">{duration}</strong>
              <span>after each send</span>
            </div>
            <div className={styles.ftUnits} role="group" aria-label="Delay unit">
              {delayUnits.map(({ name: v }, i) => (
                <button type="button" key={i} aria-pressed={i === clockUnit} onClick={() => setClockUnit(i)}>
                  {v}
                </button>
              ))}
            </div>
          </div>
          <div className={styles.ftScale}>
            <div className={styles.ftRail}>
              <div className={styles.ftFill} style={{ width: pct(amount) }} />
              {marks.map((n) => (
                <button
                  type="button"
                  key={n}
                  style={{ left: pct(n) }}
                  className={styles.ftTick}
                  data-hit={n <= amount}
                  aria-label={"Set delay to " + n + " " + name.toLowerCase().slice(0, n === 1 ? -1 : undefined)}
                  onClick={() => update(n)}
                >
                  <i />
                  {n}
                </button>
              ))}
              <span className={styles.ftThumb} style={{ left: pct(amount) }} />
            </div>
            <input
              aria-label="Follow-up delay"
              aria-valuetext={duration}
              type="range"
              min={1}
              max={max}
              step="1"
              value={amount}
              onChange={(e) => update(+e.target.value)}
            />
          </div>
        </div>
      )}
    </section>
  );
}
