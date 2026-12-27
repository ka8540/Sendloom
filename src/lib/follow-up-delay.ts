export const MINUTES_PER_DAY = 1440;
export const DEFAULT_FOLLOW_UP_DAYS = 3;
export const dayChoices = [
  [2, "Two"], [3, "Three"], [4, "Four"],
  [5, "Five"], [6, "Six"], [7, "Seven"],
  [8, "Eight"], [9, "Nine"], [10, "Ten"]
] as const;

export function validDelay(minutes: number) {
  return dayChoices.some(([days]) => minutes === days * MINUTES_PER_DAY);
}

export function delayLabel(minutes: number) {
  const choice = dayChoices.find(([days]) => days * MINUTES_PER_DAY === minutes);
  if (choice) return choice[1].toLowerCase() + " days";
  // Preserve accurate labels for historical plans.
  const unit = minutes % MINUTES_PER_DAY === 0 ? MINUTES_PER_DAY : minutes % 60 === 0 ? 60 : 1;
  const amount = minutes / unit;
  return amount + " " + (unit === MINUTES_PER_DAY ? "day" : unit === 60 ? "hour" : "minute") + (amount === 1 ? "" : "s");
}
