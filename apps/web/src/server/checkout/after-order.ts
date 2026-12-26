import "server-only";
import type { CreatedOrder } from "@masar/db";
import { orderPath, type PayMethod } from "@/config/payments";
import { localizedPath, type Locale } from "@/i18n/locales";
import { getPayments } from "../payments/runtime";
import {
  allowOrderPaymentStart,
  orderPaymentTarget,
  throttledOrderPath,
} from "../payments/start-order";
import { logCheckoutFailure } from "./failure";
import { getOrderView } from "./order-view";
import { walletBalanceForOrder } from "./wallet-balance";

export interface PlacedCheckout {
  readonly order: CreatedOrder;
  readonly locale: Locale;
  readonly method: PayMethod;
}

async function paymentPath(placed: PlacedCheckout, review: string): Promise<string> {
  const { order, locale, method } = placed;
  const token = order.publicToken;
  const payments = getPayments();
  if (payments === null || (await walletBalanceForOrder(order.orderId)) > 0) {
    return review;
  }
  if (!(await allowOrderPaymentStart(payments))) {
    return throttledOrderPath(locale, token);
  }
  const view = await getOrderView(token);
  return view === undefined
    ? review
    : orderPaymentTarget({ payments, order: view, locale, token, method });
}

/**
 * وجهة المشتري بعد إنشاء طلبه من صفحة الشراء (القرار 176): صفحة المزوّد المستضافة بالطريقة المختارة،
 * فالنموذج زر واحد «ادفع». تبقى صفحة الطلب وجهةً حين لا يُبدأ دفع من هنا: بلا مزوّد مضبوط (ومنه معاينة
 * الشراء)، أو لصاحب الطلب رصيد محفظة يختار بينه وبين البطاقة هناك، أو تجاوز حد بدء الدفع، أو تعذّر
 * البدء (تنبيهه في صفحة الطلب ومنها إعادة المحاولة). عطل غير متوقع بعد الإنشاء لا يضيّع الطلب: يُسجَّل
 * منقّحًا ويذهب المشتري إلى صفحة طلبه. الطلب قائم في كل الأحوال، ولا يُفعَّل شيء هنا.
 */
export async function afterOrderPath(placed: PlacedCheckout): Promise<string> {
  const review = localizedPath(placed.locale, orderPath(placed.order.publicToken));
  try {
    return await paymentPath(placed, review);
  } catch (error) {
    logCheckoutFailure("checkout.pay_after_order_failed", error);
    return review;
  }
}
