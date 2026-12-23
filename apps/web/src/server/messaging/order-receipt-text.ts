import "server-only";
import { receiptAr } from "@/i18n/dictionaries/receipt-ar";
import { receiptEn } from "@/i18n/dictionaries/receipt-en";
import { fill } from "@/i18n/fill";
import { getEnv } from "@/server/env";
import { standaloneYallaOrigin } from "@/server/online/public-origin";

const HALALA_PER_SAR = 100;

export interface ReceiptOrder {
  readonly reference: string;
  readonly customerName: string;
  readonly totalMinor: number;
  readonly publicToken: string;
  readonly locale: string;
  readonly items: readonly { readonly kind: string }[];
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
  const siteUrl = getEnv().SITE_URL;
  const link = isDigital
    ? `${standaloneYallaOrigin() ?? siteUrl}/online/sign-in`
    : `${siteUrl}/${isArabic ? "ar" : "en"}/checkout/orders/${order.publicToken}`;
  const amount = (order.totalMinor / HALALA_PER_SAR).toFixed(2).replace(/\.00$/, "");
  return fill(isDigital ? copy.yallaStart : copy.club, {
    name: order.customerName,
    reference: order.reference,
    total: fill(copy.total, { amount }),
    link,
  });
}
