/** عرض التقسيط كما يوافق عليه العميل: الجدول ومهلتا السماح والتجميد معًا (القرار 220). */
import {
  buildInstallmentSchedule,
  type InstallmentFrequency,
  type InstallmentSettings,
  type InstallmentTerm,
  type ScheduledPayment,
  type ScheduleRequest,
} from "./schedule";

export interface InstallmentOffer {
  readonly term: InstallmentTerm;
  readonly frequency: InstallmentFrequency;
  readonly firstPaymentMinor: number;
  /** الأقساط بعد الدفعة الأولى. */
  readonly installments: readonly ScheduledPayment[];
  readonly graceDays: number;
  readonly freezeDays: number;
}

/** null حين لا يُعرض هذا الخيار على هذا السعر (`buildInstallmentSchedule`). */
export function installmentOffer(
  settings: InstallmentSettings,
  request: ScheduleRequest,
): InstallmentOffer | null {
  const schedule = buildInstallmentSchedule(settings, request);
  if (schedule === null) {
    return null;
  }
  return {
    term: request.term,
    frequency: request.frequency,
    firstPaymentMinor: settings.firstPaymentMinor,
    installments: schedule.slice(1),
    graceDays: settings.graceDays,
    freezeDays: settings.freezeDays,
  };
}

/**
 * كل ما في العرض نصًا واحدًا: يعود مع النموذج، فإن غيّر المالك الشروط أو السعر بعد العرض لم يطابق، ولا يُلزم
 * العميل بجدول لم يره.
 */
export function installmentOfferKey(offer: InstallmentOffer): string {
  const { term, frequency, firstPaymentMinor, installments, graceDays, freezeDays } = offer;
  const payments = installments.map((payment) => [payment.dueAfterDays, payment.amountMinor]);
  return JSON.stringify([term, frequency, firstPaymentMinor, payments, graceDays, freezeDays]);
}
