export const delayUnits = [
  { name: "Minutes", minutes: 1, marks: [1, 15, 30, 45, 60] },
  { name: "Hours", minutes: 60, marks: [1, 6, 12, 18, 24] },
  { name: "Days", minutes: 1440, marks: [1, 7, 14, 21, 28] }
] as const;

export function delayLabel(minutes: number) {
  const unit = minutes % 1440 === 0 ? delayUnits[2] : minutes % 60 === 0 ? delayUnits[1] : delayUnits[0];
  const amount = minutes / unit.minutes;
  return amount + " " + unit.name.toLowerCase().slice(0, amount === 1 ? -1 : undefined);
}

export function validDelay(minutes: number) {
  return (
    Number.isInteger(minutes) &&
    minutes > 0 &&
    delayUnits.some((unit) => minutes % unit.minutes === 0 && minutes / unit.minutes <= unit.marks[4])
  );
}
