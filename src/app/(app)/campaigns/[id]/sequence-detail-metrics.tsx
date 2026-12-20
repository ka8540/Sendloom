import { SendHorizontal, ShieldAlert, TriangleAlert, Users } from "lucide-react";

import { AnalysisInfo } from "@/components/analysis/analysis-ui";
import type { RecipientOverviewDispositionCounts } from "@/lib/recipient-overview-disposition";

import styles from "./page.module.css";

const numberFormat = new Intl.NumberFormat("en-US");
const percentageFormat = new Intl.NumberFormat("en-US", {
  style: "percent",
  maximumFractionDigits: 1
});

function percentage(count: number, audience: number) {
  return audience > 0 ? percentageFormat.format(count / audience) : null;
}

type SequenceDetailMetricsProps = {
  audienceSize: number;
  counts: RecipientOverviewDispositionCounts;
  hasRun: boolean;
  isFromPreviousRun: boolean;
};

export function SequenceDetailMetrics({
  audienceSize,
  counts,
  hasRun,
  isFromPreviousRun
}: SequenceDetailMetricsProps) {
  const processed = counts.sent + counts.skipped + counts.needsAttention;
  const processedPercentage = hasRun ? percentage(processed, audienceSize) : null;
  const ratio = (count: number) => {
    if (!hasRun) return "No run yet";
    const value = percentage(count, audienceSize);
    return value === null ? "No recipients" : `${value} of audience`;
  };

  const metrics = [
    {
      label: "Audience size",
      icon: Users,
      tone: "audience",
      value: audienceSize,
      meta: isFromPreviousRun ? "Total recipients · Last run" : "Total recipients",
      ratio: !hasRun ? "Not launched" : processedPercentage === null ? "No recipients" : `${processedPercentage} processed`,
      explanation: "The total audience for the displayed run (or the contact list before launch). Processed includes recipients with a successful send, skipped outcome, or recorded issue; issues may still be retryable."
    },
    {
      label: "Successful sends",
      icon: SendHorizontal,
      tone: "sent",
      value: counts.sent,
      meta: "Accepted by provider",
      ratio: ratio(counts.sent),
      explanation: "Recipients classified as successfully sent, including opened and clicked messages. Provider acceptance does not guarantee inbox delivery; known invalid or failed outcomes are excluded by the shared recipient classification."
    },
    {
      label: "Skipped / invalid",
      icon: ShieldAlert,
      tone: "skipped",
      value: counts.skipped,
      meta: "Invalid or excluded",
      ratio: ratio(counts.skipped),
      explanation: "Recipients skipped because their address was invalid, permanently rejected, suppressed, or otherwise excluded. These are not counted as technical send failures."
    },
    {
      label: "Needs attention",
      icon: TriangleAlert,
      tone: counts.needsAttention > 0 ? "attention" : "neutral",
      value: counts.needsAttention,
      meta: !hasRun ? "No run yet" : counts.needsAttention > 0 ? "Send or delivery issues" : "No issues reported",
      ratio: ratio(counts.needsAttention),
      explanation: "Recipients with technical, retryable, or unconfirmed delivery failures that need attention. Invalid or excluded recipients are counted separately."
    }
  ];

  return (
    <div className={styles.metrics}>
      {metrics.map(({ label, icon: Icon, tone, value, meta, ratio: metricRatio, explanation }) => (
        <article className={styles.metricCard} data-tone={tone} key={label}>
          <div className={styles.metricIcon}>
            <Icon aria-hidden="true" />
          </div>
          <div className={styles.metricCopy}>
            <span className={styles.metricLabel}>
              {label}
              <span className={styles.metricLabelInfo}>
                <AnalysisInfo label={`About ${label.toLowerCase()}`}>{explanation}</AnalysisInfo>
              </span>
            </span>
            <span className={styles.metricMeta}>{meta}</span>
            <span className={styles.metricRatio}>{metricRatio}</span>
          </div>
          <strong className={styles.metricValue} aria-label={`${numberFormat.format(value)} ${label.toLowerCase()}`}>
            {numberFormat.format(value)}
          </strong>
        </article>
      ))}
    </div>
  );
}
