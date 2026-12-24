import Link from "next/link";
import { checkoutAr } from "@/i18n/dictionaries/checkout-ar";
import { online as t, orderStateText } from "@/i18n/dictionaries/online-ar";
import { paymentAr } from "@/i18n/dictionaries/payment-ar";
import { Card } from "./frame";
import type { InactivePurchaseState } from "./purchase-state";
import { SupportLink } from "./support-link";

const { review } = checkoutAr;
const { headline } = paymentAr;
/** الباقات المعروضة الآن: برنامج الطلب نفسه قد لا يكون معروضًا للبيع بعد. */
const PLANS_HREF = "/online#subscribe";

interface StateView {
  readonly title: string;
  readonly body: string;
  /** زر الباقات؛ بلا زر لمن دفع أو قد يكون دفع، فلا يدفع مرتين. */
  readonly action?: string;
  /** رابط إعادة التحقق من المزوّد. */
  readonly recheck?: true;
}

const VIEWS: Readonly<Record<InactivePurchaseState, StateView>> = {
  verifying: { title: headline.verifyingTitle, body: headline.verifyingLead, recheck: true },
  review: { title: headline.reviewTitle, body: headline.reviewLead },
  sales_closed: { title: review.statuses.pending, body: t.serviceOff },
  too_late: { ...orderStateText.tooLate, action: review.startAgain },
  expired: { title: review.expiredTitle, body: review.expiredLead, action: review.startAgain },
  cancelled: { ...orderStateText.cancelled, action: review.startAgain },
  refunded: { ...orderStateText.refunded, action: review.startAgain },
  ended: orderStateText.ended,
  inactive: orderStateText.inactive,
};

/** طلب لا يُدفع: حالته الفعلية وخطوة تالية، بلا زر دفع (EA-063). */
export function InactiveOrder({
  state,
  programName,
  reference,
}: {
  readonly state: InactivePurchaseState;
  readonly programName: string;
  readonly reference: string;
}) {
  const { title, body, action, recheck } = VIEWS[state];
  return (
    <Card title={title}>
      <p>{programName}</p>
      <p className="mo-reference" dir="ltr">
        {reference}
      </p>
      <p>{body}</p>
      <div className="mo-actions">
        {action !== undefined && (
          <Link className="mo-primary" href={PLANS_HREF}>
            {action}
          </Link>
        )}
        {recheck && (
          <Link className="mo-secondary" href="/online/status">
            {t.check}
          </Link>
        )}
        <SupportLink />
      </div>
    </Card>
  );
}
