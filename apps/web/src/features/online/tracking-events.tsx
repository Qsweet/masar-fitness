import { majorNumber, type Money } from "@masar/domain";
import { PageEvent } from "@/components/tracking/page-event";
import { getOrderView } from "@/server/checkout/order-view";
import { purchasePayload } from "@/server/tracking/purchase-event";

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

/** نسخة المتصفح من شراء يلا ستارت: لطلب مدفوع، بمعرّف الخادم نفسه فلا يتكرر. */
export async function OnlinePurchaseEvent({ token }: { readonly token: string | null }) {
  const order = token === null ? undefined : await getOrderView(token);
  const purchase = order === undefined ? null : await purchasePayload(order, "ar");
  return purchase === null ? null : (
    <PageEvent event="purchase" payload={purchase} onceKey={purchase.eventId} />
  );
}
