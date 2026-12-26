import { majorNumber, type Money } from "@masar/domain";
import { PageEvent } from "@/components/tracking/page-event";

/** صفحة بيانات المشتري في يلا ستارت: `begin_checkout` كصفحة الشراء في النادي. */
export function OnlineCheckoutEvent({
  slug,
  name,
  total,
}: {
  readonly slug: string;
  readonly name: string;
  readonly total: Money;
}) {
  const price = majorNumber(total.amountMinor);
  const payload = {
    value: price,
    valueMinor: total.amountMinor,
    currency: total.currency,
    lines: [{ id: slug, name, price, priceMinor: total.amountMinor }],
  };
  return <PageEvent event="begin_checkout" payload={payload} />;
}
