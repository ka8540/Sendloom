import { Temporal } from "@js-temporal/polyfill";
import { MAX_FOLLOW_UP_DAYS, MINUTES_PER_DAY, validDelay } from "@/lib/follow-up-delay";

type FollowUpClock = { sendTime?: string | null; timeZone?: string | null };

export function validFollowUpClock({ sendTime, timeZone }: FollowUpClock) {
  if (sendTime == null && timeZone == null) return true;
  if (!sendTime || !/^([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(sendTime)) return false;
  if (!timeZone || timeZone.length > 100 || !/^[A-Za-z][A-Za-z0-9_+\-/]*$/.test(timeZone)) return false;
  try {
    new Intl.DateTimeFormat("en", { timeZone });
    return true;
  } catch {
    return false;
  }
}

// A clock time means calendar days in the chosen zone. Without a clock,
// keep the exact elapsed-day behavior of existing and manual plans.
export function followUpWindow(
  sentAt: number,
  plan: FollowUpClock & { delayMinutes: number | null },
  minimumMinutes = 0
) {
  const delay = plan.delayMinutes ?? MINUTES_PER_DAY;
  if (!validDelay(delay) || !validFollowUpClock(plan) || !Number.isFinite(sentAt)) return null;
  if (!plan.sendTime || !plan.timeZone) {
    return {
      earliest: sentAt + delay * 60_000,
      expires: sentAt + (MAX_FOLLOW_UP_DAYS + 1) * MINUTES_PER_DAY * 60_000
    };
  }
  if (plan.delayMinutes == null) return null;
  const day = Temporal.Instant.fromEpochMilliseconds(sentAt).toZonedDateTimeISO(plan.timeZone).toPlainDate();
  // Temporal's compatible disambiguation moves gaps forward by the DST
  // change and chooses the first occurrence of a repeated time.
  const target = day
    .add({ days: delay / MINUTES_PER_DAY })
    .toZonedDateTime({ timeZone: plan.timeZone, plainTime: plan.sendTime });
  const expires = day.add({ days: MAX_FOLLOW_UP_DAYS + 1 }).toZonedDateTime(plan.timeZone);
  return {
    earliest: Math.max(target.epochMilliseconds, sentAt + minimumMinutes * 60_000),
    expires: expires.epochMilliseconds
  };
}
