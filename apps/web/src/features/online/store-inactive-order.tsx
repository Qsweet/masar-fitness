import Link from "next/link";
import { checkoutAr } from "@/i18n/dictionaries/checkout-ar";
import { orderStateText } from "@/i18n/dictionaries/online-ar";
import { Card } from "./frame";
import type { InactivePurchaseState } from "./purchase-state";
import { SupportLink } from "./support-link";

const { review } = checkoutAr;
/** الباقات المعروضة الآن: برنامج الطلب نفسه قد لا يكون معروضًا للبيع بعد. */
const PLANS_HREF = "/online#subscribe";

interface StateView {
  readonly title: string;
  readonly body: string;
  /** زر الباقات؛ بلا زر لمن دفع ولم يُفعَّل، فلا يدفع مرتين. */
  readonly action?: string;
}

const VIEWS: Readonly<Record<InactivePurchaseState, StateView>> = {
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
  const { title, body, action } = VIEWS[state];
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
        <SupportLink />
      </div>
    </Card>
  );
}
