import Link from "next/link";
import { daysText } from "@/i18n/dictionaries/online-days-ar";
import { periodText } from "@/i18n/dictionaries/online-period-ar";
import { fill } from "@/i18n/fill";
import type { RenewalOffer } from "@/server/online/renewal-account";
import { longDate } from "./online-display";

/** ما ستفعله المدة قبل الدفع: تُضاف إلى الاشتراك المفتوح بنهايته الجديدة، أو تبدأ من لحظة الدفع. */
export function PeriodNotice({
  accessDays,
  renewal,
}: {
  readonly accessDays: number;
  readonly renewal: RenewalOffer | null;
}) {
  const days = daysText(accessDays);
  if (renewal?.kind === "renews") {
    return (
      <p className="mo-meta" data-testid="period-notice">
        <strong>{fill(periodText.renews, { days, date: longDate(renewal.endsAt) })}</strong>{" "}
        {fill(periodText.renewsNote, { email: renewal.email })}
      </p>
    );
  }
  return (
    <p className="mo-meta" data-testid="period-notice">
      <strong>{fill(periodText.startsAtPayment, { days })}</strong>{" "}
      {renewal === null ? (
        periodText.unsigned
      ) : (
        <>
          {periodText.prove}{" "}
          <Link className="mo-link" href="/online/sign-in">
            {periodText.proveLink}
          </Link>
        </>
      )}
    </p>
  );
}

/** الطلب المنتظر دفعه: نهايته محسوبة من حسابه الآن. */
export function OrderPeriodNotice({
  accessDays,
  endsAt,
}: {
  readonly accessDays: number;
  readonly endsAt: Date | null;
}) {
  if (endsAt === null) return <PeriodNotice accessDays={accessDays} renewal={null} />;
  const values = { days: daysText(accessDays), date: longDate(endsAt) };
  return (
    <p className="mo-meta" data-testid="period-notice">
      <strong>{fill(periodText.renews, values)}</strong> {periodText.renewsFreeze}
    </p>
  );
}
