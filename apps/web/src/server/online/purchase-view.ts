import "server-only";
import { getOrderPaymentSummary } from "@masar/db";
import { paymentDeadline } from "@masar/domain";
import { payMethodOf, type PayMethod } from "@/config/payments";
import { purchaseState, type PurchaseState } from "@/features/online/purchase-state";
import { requestIp } from "../checkout/throttle";
import { getDb } from "../db";
import { getPayments } from "../payments/runtime";
import { allowPaymentCheck } from "../payments/throttle";
import { verifyOrderPayment } from "../payments/verify";
import { readPurchase } from "./auth";
import { onlineSalesOpen } from "./config";

type Purchase = NonNullable<Awaited<ReturnType<typeof readPurchase>>>;

export interface PurchaseView {
  readonly purchase: Purchase;
  readonly state: PurchaseState;
  /** طريقة الجلسة المفتوحة: الزر الأساسي يكملها هي، فغيرها مرفوض ما دامت حيّة. */
  readonly method: PayMethod;
}

/** المعاينة بلا مزوّد: دفعها محاكاة لا مهلة لها عنده. */
function hasTimeToPay(orderExpiresAt: Date, preview: boolean): boolean {
  if (preview) return true;
  const deps = getPayments()?.deps;
  if (deps === undefined) return false;
  const { minPaymentMinutes } = deps;
  return paymentDeadline({ now: deps.clock(), orderExpiresAt, minPaymentMinutes }).ok;
}

/** طلب صاحب كوكي الشراء وما يُعرض له، أو null. `verify`: يسأل المزوّد أولًا (شاشة الحالة). */
export async function readPurchaseView(
  verify: boolean,
  preview: boolean,
): Promise<PurchaseView | null> {
  const found = await readPurchase();
  if (found === null) return null;
  const { orderId } = found;
  const check = verify && !preview && found.order.status === "pending_payment";
  if (check && allowPaymentCheck(await requestIp())) await verifyOrderPayment(orderId);
  const { liveAttempt, hasOpenIncident } = await getOrderPaymentSummary(getDb(), orderId);
  // الطلب بعد المحاولة: دفعة تكتمل بين القراءتين تظهر مدفوعة، لا طلبًا فائتًا بلا محاولة
  const purchase = (await readPurchase()) ?? found;
  const { grantedAt, expiresAt, freeze } = purchase.access;
  const state = purchaseState(
    { grantedAt, expiresAt, freeze, order: purchase.order },
    {
      liveAttempt,
      hasOpenIncident,
      salesOpen: preview || onlineSalesOpen(),
      hasTime: hasTimeToPay(purchase.order.expiresAt, preview),
    },
    new Date(),
  );
  const method = liveAttempt === null ? "moyasar" : payMethodOf(liveAttempt.provider);
  return { purchase, state, method };
}
