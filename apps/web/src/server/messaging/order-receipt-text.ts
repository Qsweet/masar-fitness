import "server-only";
import { receiptAr } from "@/i18n/dictionaries/receipt-ar";
import { receiptEn } from "@/i18n/dictionaries/receipt-en";
import { fill } from "@/i18n/fill";
import { clubOrigin, yallaOrigin } from "@/server/public-origin";
import { sarAmountText } from "./amount-text";

export interface ReceiptOrder {
  readonly reference: string;
  readonly customerName: string;
  readonly totalMinor: number;
  /** ما دُفع الآن من طلب مقسَّط، وnull لغيره. */
  readonly firstPaymentMinor: number | null;
  readonly publicToken: string;
  readonly locale: string;
  readonly items: readonly { readonly kind: string }[];
}

type ReceiptCopy = typeof receiptAr | typeof receiptEn;

/** المقسَّط: الإجمالي وما دُفع منه، فلا يفهم العميل أن الباقي سُدِّد (القرار 220). */
function totalText(copy: ReceiptCopy, { totalMinor, firstPaymentMinor }: ReceiptOrder): string {
  const amount = sarAmountText(totalMinor);
  return firstPaymentMinor === null
    ? fill(copy.total, { amount })
    : fill(copy.firstPayment, { amount, paid: sarAmountText(firstPaymentMinor) });
}

/**
 * نص الإيصال باسم علامة المنتج ورابطها. البرنامج الرقمي لا يجتمع مع غيره في طلب (قواعد السلة: الإضافات
 * للاشتراك وحده)، فوجود سطر `digital_program` يعني أن الطلب كله يلا ستارت. رابطه صفحة الدخول بالبريد لا
 * `/online/status`: تلك تُقرأ من كوكي الشراء، فتعطي 404 لمن يفتح الرسالة من متصفح آخر.
 */
export function receiptMessageText(order: ReceiptOrder): string {
  const isArabic = order.locale === "ar";
  const copy = isArabic ? receiptAr : receiptEn;
  const isDigital = order.items.some((item) => item.kind === "digital_program");
  const link = isDigital
    ? `${yallaOrigin()}/online/sign-in`
    : `${clubOrigin()}/${isArabic ? "ar" : "en"}/checkout/orders/${order.publicToken}`;
  return fill(isDigital ? copy.yallaStart : copy.club, {
    name: order.customerName,
    reference: order.reference,
    total: totalText(copy, order),
    link,
  });
}
