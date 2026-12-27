export const MINUTES_PER_DAY = 1440;
export const DEFAULT_FOLLOW_UP_DAYS = 3;
export const MIN_FOLLOW_UP_DAYS = 1;
export const MAX_FOLLOW_UP_DAYS = 10;

export function validDelay(minutes: number) {
  const days = minutes / MINUTES_PER_DAY;
  return Number.isInteger(days) && days >= MIN_FOLLOW_UP_DAYS && days <= MAX_FOLLOW_UP_DAYS;
}

const dayNames = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];

export function delayLabel(minutes: number) {
  if (validDelay(minutes)) {
    const days = minutes / MINUTES_PER_DAY;
    return dayNames[days - 1] + (days === 1 ? " day" : " days");
  }
  // Preserve accurate labels for historical plans.
  const unit = minutes % MINUTES_PER_DAY === 0 ? MINUTES_PER_DAY : minutes % 60 === 0 ? 60 : 1;
  const amount = minutes / unit;
  return (
    amount +
    " " +
    (unit === MINUTES_PER_DAY ? "day" : unit === 60 ? "hour" : "minute") +
    (amount === 1 ? "" : "s")
  );
}

export function formatFollowUpTime(time: string) {
  const [hour, minute, second] = time.split(":");
  const h = Number(hour);
  return String(h % 12 || 12).padStart(2, "0") + ":" + minute + ":" + second + (h >= 12 ? " PM" : " AM");
}

export function followUpTimingLabel(minutes: number, sendTime?: string | null, timeZone?: string | null) {
  const delay = delayLabel(minutes);
  return sendTime && timeZone
    ? delay + " later at " + formatFollowUpTime(sendTime) + " (" + timeZone.replaceAll("_", " ") + ")"
    : delay + " after each send";
}
