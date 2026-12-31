/**
 * التقسيط المباشر (القرار 220): دفعة أولى الآن، والباقي أسبوعيًا أو شهريًا، لباقتي 6 أشهر وسنة وحدهما.
 * المجموع يساوي سعر الباقة بالهللة دائمًا: الأقساط بريالات صحيحة، والقسط الأخير يحمل الفرق.
 */
export const INSTALLMENT_TERMS = ["halfYear", "year"] as const;
export type InstallmentTerm = (typeof INSTALLMENT_TERMS)[number];

export const INSTALLMENT_FREQUENCIES = ["weekly", "monthly"] as const;
export type InstallmentFrequency = (typeof INSTALLMENT_FREQUENCIES)[number];

/** الأيام بين قسط وقسط. الشهري بعد شهر كامل من الدفعة الأولى: قرار المالك. */
export const INSTALLMENT_INTERVAL_DAYS: Readonly<Record<InstallmentFrequency, number>> = {
  weekly: 7,
  monthly: 30,
};

const TERM_MONTHS: Readonly<Record<InstallmentTerm, number>> = { halfYear: 6, year: 12 };
const DAYS_PER_TERM_MONTH = 30;
const MINOR_PER_MAJOR = 100;

export interface InstallmentSettings {
  readonly firstPaymentMinor: number;
  /** عدد الأقساط بعد الدفعة الأولى لكل مدة وتكرار؛ 0 = هذا الخيار لا يُعرض. */
  readonly counts: Readonly<
    Record<InstallmentTerm, Readonly<Record<InstallmentFrequency, number>>>
  >;
  /** أيام السماح بعد الاستحقاق قبل التجميد. */
  readonly graceDays: number;
  /** أيام التجميد قبل انتهاء الاشتراك. */
  readonly freezeDays: number;
}

/** قيم المالك في 2026-12-30، وتسري حتى يعدّلها من اللوحة. */
export const OWNER_INSTALLMENT_SETTINGS: InstallmentSettings = {
  firstPaymentMinor: 29_900,
  counts: { halfYear: { weekly: 7, monthly: 2 }, year: { weekly: 12, monthly: 3 } },
  graceDays: 3,
  freezeDays: 14,
};

export interface ScheduledPayment {
  /** 0 للدفعة الأولى، ثم 1 فما فوق. */
  readonly sequence: number;
  /** أيام الاستحقاق من يوم الدفعة الأولى. */
  readonly dueAfterDays: number;
  readonly amountMinor: number;
}

/** أقصى عدد أقساط يُستحق آخرها قبل نهاية المدة: لا قسط بعد انتهاء الاشتراك. */
export function maxInstallments(term: InstallmentTerm, frequency: InstallmentFrequency): number {
  return Math.floor(
    (TERM_MONTHS[term] * DAYS_PER_TERM_MONTH - 1) / INSTALLMENT_INTERVAL_DAYS[frequency],
  );
}

export function installmentTerm(months: number | null): InstallmentTerm | null {
  return INSTALLMENT_TERMS.find((term) => TERM_MONTHS[term] === months) ?? null;
}

export interface ScheduleRequest {
  readonly totalMinor: number;
  readonly term: InstallmentTerm;
  readonly frequency: InstallmentFrequency;
}

/**
 * جدول الدفعات، أو null حين لا يصح: الخيار مغلق، أو السعر لا يزيد على الدفعة الأولى بما يكفي ريالًا
 * على الأقل لكل قسط.
 */
export function buildInstallmentSchedule(
  settings: InstallmentSettings,
  { totalMinor, term, frequency }: ScheduleRequest,
): readonly ScheduledPayment[] | null {
  const count = settings.counts[term][frequency];
  const remaining = totalMinor - settings.firstPaymentMinor;
  if (count === 0 || remaining < count * MINOR_PER_MAJOR) {
    return null;
  }
  const regular = Math.floor(remaining / count / MINOR_PER_MAJOR) * MINOR_PER_MAJOR;
  const later = Array.from({ length: count }, (_, index) => ({
    sequence: index + 1,
    dueAfterDays: (index + 1) * INSTALLMENT_INTERVAL_DAYS[frequency],
    amountMinor: index + 1 === count ? remaining - regular * (count - 1) : regular,
  }));
  return [{ sequence: 0, dueAfterDays: 0, amountMinor: settings.firstPaymentMinor }, ...later];
}
