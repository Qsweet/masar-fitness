import type { CheckoutField } from "@/server/checkout/form-schema";

/**
 * معرّفات الحقول الظاهرة في صفحة الشراء: ملخص الأخطاء يربط إليها، والكوبون في نموذج الخيارات
 * بينما الاسم والجوال والبريد في نموذج البيانات.
 */
export const FIELD_IDS: Readonly<Record<Exclude<CheckoutField, "form">, string>> = {
  name: "buyer-name",
  mobile: "buyer-mobile",
  email: "buyer-email",
  coupon: "coupon",
  signature: "contract-signature",
  contract: "contract-consent",
  planConsent: "plan-consent",
  agreement: "buyer-agreement",
};

/** ترتيب عرض الأخطاء في الملخص: ترتيب الحقول في الصفحة، ثم خطأ النموذج العام. */
export const FIELD_ORDER: readonly CheckoutField[] = [
  "coupon",
  "name",
  "mobile",
  "email",
  "signature",
  "contract",
  "planConsent",
  "agreement",
  "form",
];

export function errorId(field: CheckoutField): string {
  return `${field}-error`;
}
