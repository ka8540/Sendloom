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
