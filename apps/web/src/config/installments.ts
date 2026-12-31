import type { BnplAvailability } from "@masar/payments";

/** «التقسيط على ٦ و١٢ فقط» (المالك، القرار 198): الأشهر المدفوعة، بلا الأشهر المجانية. */
const INSTALLMENT_MONTHS = { halfYear: 6, year: 12 } as const;
/** المدتان نفساهما في يلا ستارت، حيث المدة أيام. */
const INSTALLMENT_ACCESS_DAYS = { halfYear: 180, year: 365 } as const;

const MONTHS: readonly number[] = Object.values(INSTALLMENT_MONTHS);
const DAYS: readonly number[] = Object.values(INSTALLMENT_ACCESS_DAYS);

const NO_INSTALLMENTS: BnplAvailability = { tabby: false, tamara: false };

interface InstallmentTerm {
  readonly paidMonths?: number | null | undefined;
  readonly accessDays?: number | undefined;
}

/** يُقسَّط ما فيه اشتراك 6 أشهر أو 12. اليوم والأسبوع والشهر و3 أشهر والتدريب والخدمات: لا. */
export function allowsInstallments(terms: readonly InstallmentTerm[]): boolean {
  return terms.some(
    ({ paidMonths, accessDays }) =>
      MONTHS.includes(paidMonths ?? 0) || DAYS.includes(accessDays ?? 0),
  );
}

/** المزوّدون المفعَّلون لهذا الشراء. الخادم يرفض غيرهم عند بدء الدفع بالقاعدة نفسها. */
export function installmentsFor(
  bnpl: BnplAvailability,
  terms: readonly InstallmentTerm[],
): BnplAvailability {
  return allowsInstallments(terms) ? bnpl : NO_INSTALLMENTS;
}

/**
 * نص شروط التقسيط المباشر (القرار 220) الذي يوقّعه العميل. null: لم يُعتمد نشره بعد، فلا يُفتح التقسيط من اللوحة
 * ولا يظهر في الموقع.
 */
export function directInstallmentTerms(): { readonly ar: string; readonly en: string } | null {
  return null;
}
