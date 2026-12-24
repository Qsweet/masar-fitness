import "server-only";
import { findLatestAttemptForOrder } from "@masar/db";
import { syncAttempt } from "@masar/payments";
import { logCheckoutFailure } from "../checkout/failure";
import { getDb } from "../db";
import { dispatchOrderReceiptIfNeeded } from "../messaging/order-receipt";
import { syncDepsFor } from "./bnpl-engine";

/**
 * التحقق الخادمي من دفع طلب عند عودة العميل: يقرأ أحدث محاولة للطلب من المزوّد بالمفتاح السري
 * (`syncAttempt`)، ومزوّدها مزوّد المحاولة نفسها (بطاقة أو تقسيط). لا يأخذ شيئًا من رابط العودة، ولا يرمي: أي عطل يُسجَّل والصفحة تعرض الحالة
 * المحفوظة («نتحقق من دفعتك»)، والمطابقة الدورية تحسمها.
 */
export async function verifyOrderPayment(orderId: string): Promise<void> {
  try {
    const attempt = await findLatestAttemptForOrder(getDb(), orderId);
    const deps = attempt === undefined ? null : syncDepsFor(attempt.provider);
    if (attempt !== undefined && deps !== null) {
      await syncAttempt(deps, attempt.id, "return");
      await dispatchOrderReceiptIfNeeded(orderId);
    }
  } catch (error) {
    logCheckoutFailure("payment.return_verify_failed", error);
  }
}
