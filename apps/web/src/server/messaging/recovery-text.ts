import "server-only";
import { recoveryAr } from "@/i18n/dictionaries/recovery-ar";
import { recoveryEn } from "@/i18n/dictionaries/recovery-en";
import { fill } from "@/i18n/fill";
import { getEnv } from "@/server/env";
import { sarAmountText } from "./amount-text";

export interface RecoveryOrder {
  readonly reference: string;
  readonly customerName: string;
  readonly totalMinor: number;
  readonly publicToken: string;
  readonly locale: string;
}

/**
 * نص تذكير الطلب غير المكتمل بلغة الطلب، برابط صفحة الطلب نفسها. مصدر واحد لعنوان الموقع: `SITE_URL`
 * المتحقَّق منه عند الإقلاع، بلا عنوان احتياطي في الكود.
 */
export function recoveryMessageText(order: RecoveryOrder): string {
  const isArabic = order.locale === "ar";
  const copy = isArabic ? recoveryAr : recoveryEn;
  const base = getEnv().SITE_URL.replace(/\/$/, "");
  return fill(copy.message, {
    name: order.customerName,
    reference: order.reference,
    total: fill(copy.total, { amount: sarAmountText(order.totalMinor) }),
    link: `${base}/${isArabic ? "ar" : "en"}/checkout/orders/${order.publicToken}`,
  });
}
