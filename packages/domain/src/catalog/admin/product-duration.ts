/** وحدة مدة الاشتراك في النموذج. الأسبوع يُحفظ سبعة أيام (القرار 174). */
export const DURATION_UNITS = ["months", "weeks", "days"] as const;
export type DurationUnit = (typeof DURATION_UNITS)[number];

const DAYS_PER_WEEK = 7;

/** أيام عدد من الأسابيع. */
export function weeksToDays(weeks: number): number {
  return weeks * DAYS_PER_WEEK;
}

export function isDurationUnit(value: unknown): value is DurationUnit {
  return DURATION_UNITS.some((unit) => unit === value);
}

/** وحدة العرض لمدة محفوظة بالأيام: أسابيع حين تقبل القسمة على سبعة، وإلا أيام. */
export function passDurationUnit(days: number): {
  readonly unit: "weeks" | "days";
  readonly count: number;
} {
  return days % DAYS_PER_WEEK === 0
    ? { unit: "weeks", count: days / DAYS_PER_WEEK }
    : { unit: "days", count: days };
}
