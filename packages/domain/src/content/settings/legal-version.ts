import type { LegalSetting } from "./defs/pages";

/**
 * نسخة النص القانوني الذي وافق عليه المشتري (القرار 161): بصمة المحتوى نفسه لا رقم يكتبه موظف، فلا
 * يتغير النص والنسخة ثابتة. يدخلها تاريخ التحديث والمقدمة والأقسام بلغتيها وترتيبها، ولا يدخلها علما
 * النشر والمراجعة: إخفاء الصفحة ثم إعادة نشرها بالنص نفسه نسخة واحدة. دالة التجزئة تُحقن (المجال بلا منصة).
 */
export function legalTextVersion(page: LegalSetting, sha256Hex: (text: string) => string): string {
  return sha256Hex(
    JSON.stringify([
      page.updatedOn,
      [page.intro.ar, page.intro.en],
      page.sections.map(({ heading, body }) => [heading.ar, heading.en, body.ar, body.en]),
    ]),
  );
}

/** ما وافق عليه المشتري لحظة الطلب، من صفحتي النادي أو صفحتي يلا ستارت بحسب البائع: نسخة الشروط ونسخة سياسة الاسترجاع المنشورتين. */
export interface PurchaseAgreement {
  readonly termsVersion: string;
  readonly returnsVersion: string;
}
