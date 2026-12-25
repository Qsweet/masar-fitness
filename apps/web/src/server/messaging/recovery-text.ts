import "server-only";
import { recoveryAr } from "@/i18n/dictionaries/recovery-ar";
import { recoveryEn } from "@/i18n/dictionaries/recovery-en";
import { fill } from "@/i18n/fill";
import { clubOrigin } from "@/server/public-origin";
import { sarAmountText } from "./amount-text";

export interface RecoveryOrder {
  readonly reference: string;
  readonly customerName: string;
  readonly totalMinor: number;
  readonly publicToken: string;
  readonly locale: string;
}

/**
 * نص تذكير الطلب غير المكتمل بلغة الطلب، برابط صفحة الطلب نفسها على أصل النادي المعتمد (`clubOrigin`،
 * القرار 144): المصدر الوحيد لأصل الروابط المطلقة، بلا عنوان احتياطي في الكود.
 */
export function recoveryMessageText(order: RecoveryOrder): string {
  const isArabic = order.locale === "ar";
  const copy = isArabic ? recoveryAr : recoveryEn;
  return fill(copy.message, {
    name: order.customerName,
    reference: order.reference,
    total: fill(copy.total, { amount: sarAmountText(order.totalMinor) }),
    link: `${clubOrigin()}/${isArabic ? "ar" : "en"}/checkout/orders/${order.publicToken}`,
  });
}
