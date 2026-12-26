import { periodText } from "@/i18n/dictionaries/online-period-ar";
import { fill } from "@/i18n/fill";

/** يُقال قبل الدفع: المدة تبدأ من لحظته، ولا تُجمع مع اشتراك سارٍ. */
export function PeriodNotice({ accessDays }: { readonly accessDays: number }) {
  return (
    <p className="mo-meta">
      <strong>{fill(periodText.startsAtPayment, { days: String(accessDays) })}</strong>{" "}
      {periodText.notAdded}
    </p>
  );
}
