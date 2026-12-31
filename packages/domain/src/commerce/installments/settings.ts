import { IssueList, parseWholeNumber, type Validated } from "../../field-input";
import { err, ok } from "../../result";
import { parseSarAmount } from "../../sar-amount";
import {
  INSTALLMENT_FREQUENCIES,
  INSTALLMENT_TERMS,
  maxInstallments,
  type InstallmentFrequency,
  type InstallmentSettings,
  type InstallmentTerm,
} from "./schedule";

/** حدود إدخال تقنية، لا قواعد عمل. */
export const MAX_GRACE_DAYS = 30;
export const MAX_FREEZE_DAYS = 90;

export type InstallmentCountField = `${InstallmentFrequency}${Capitalize<InstallmentTerm>}`;
export type InstallmentField = "firstPayment" | "graceDays" | "freezeDays" | InstallmentCountField;

export function countField(
  term: InstallmentTerm,
  frequency: InstallmentFrequency,
): InstallmentCountField {
  return term === "year" ? `${frequency}Year` : `${frequency}HalfYear`;
}

export type InstallmentSettingsInput = Readonly<Record<InstallmentField, string>>;

function wholeWithin(
  issues: IssueList,
  input: InstallmentSettingsInput,
  { field, max, reason }: { field: InstallmentField; max: number; reason: string },
): number {
  const value = parseWholeNumber(input[field]);
  if (value === null || value < 0 || value > max) {
    issues.add(field, reason);
    return 0;
  }
  return value;
}

function parseFirstPayment(issues: IssueList, text: string): number {
  const amount = parseSarAmount(text);
  if (!amount.ok || amount.value === 0) {
    issues.add("firstPayment", "installments.first_payment_invalid");
    return 0;
  }
  return amount.value;
}

/** إعدادات التقسيط كما تُحفظ. عدد 0 يخفي خياره، ولا يُقبل عدد يتجاوز به آخر قسط نهاية الاشتراك. */
export function validateInstallmentSettings(
  input: InstallmentSettingsInput,
): Validated<InstallmentSettings> {
  const issues = new IssueList();
  const count = (term: InstallmentTerm, frequency: InstallmentFrequency): number =>
    wholeWithin(issues, input, {
      field: countField(term, frequency),
      max: maxInstallments(term, frequency),
      reason: "installments.count_invalid",
    });
  const settings: InstallmentSettings = {
    firstPaymentMinor: parseFirstPayment(issues, input.firstPayment),
    counts: {
      halfYear: { weekly: count("halfYear", "weekly"), monthly: count("halfYear", "monthly") },
      year: { weekly: count("year", "weekly"), monthly: count("year", "monthly") },
    },
    graceDays: wholeWithin(issues, input, {
      field: "graceDays",
      max: MAX_GRACE_DAYS,
      reason: "installments.grace_invalid",
    }),
    freezeDays: wholeWithin(issues, input, {
      field: "freezeDays",
      max: MAX_FREEZE_DAYS,
      reason: "installments.freeze_invalid",
    }),
  };
  return issues.empty ? ok(settings) : err(issues.all);
}

export function sameInstallmentSettings(a: InstallmentSettings, b: InstallmentSettings): boolean {
  return (
    a.firstPaymentMinor === b.firstPaymentMinor &&
    a.graceDays === b.graceDays &&
    a.freezeDays === b.freezeDays &&
    INSTALLMENT_TERMS.every((term) =>
      INSTALLMENT_FREQUENCIES.every(
        (frequency) => a.counts[term][frequency] === b.counts[term][frequency],
      ),
    )
  );
}
