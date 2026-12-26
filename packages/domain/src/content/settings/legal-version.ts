import type { LegalSetting } from "./defs/pages";

/**
 * نسخة النص القانوني الذي وافق عليه المشتري (القرار 161): بصمة المحتوى نفسه لا رقم يكتبه موظف، فلا
 * يتغير النص والنسخة ثابتة. يدخلها تاريخ التحديث والمقدمة والأقسام بلغتيها وترتيبها، ولا يدخلها علما
 * النشر والمراجعة: إخفاء الصفحة ثم إعادة نشرها بالنص نفسه نسخة واحدة. دالة التجزئة تُحقن (المجال بلا منصة).
 */
export function legalTextVersion(page: LegalSetting, sha256Hex: (text: string) => string): string {
  return sha256Hex(legalTextContent(page));
}

/** النص الذي تُحسب منه البصمة بحرفه. يُحفظ مع العقد الموقّع فيُعاد رسمه منه وتُتحقق بصمته (القرار 183). */
export function legalTextContent(page: LegalSetting): string {
  return JSON.stringify([
    page.updatedOn,
    [page.intro.ar, page.intro.en],
    page.sections.map(({ heading, body }) => [heading.ar, heading.en, body.ar, body.en]),
  ]);
}

/** ما يُقرأ من نص قانوني: بلا علمي النشر والمراجعة. */
export type LegalText = Pick<LegalSetting, "updatedOn" | "intro" | "sections">;

const isTexts = (value: unknown, length: number): value is string[] =>
  Array.isArray(value) &&
  value.length === length &&
  value.every((item) => typeof item === "string");

const INTRO_PARTS = 2;
const SECTION_PARTS = 4;

/** عكس `legalTextContent`. null: ليس من صيغتها. */
export function readLegalText(content: string): LegalText | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    return null;
  }
  const [updatedOn, intro, sections] = Array.isArray(parsed) ? (parsed as unknown[]) : [];
  if (typeof updatedOn !== "string" || !isTexts(intro, INTRO_PARTS) || !Array.isArray(sections)) {
    return null;
  }
  const rows: unknown[] = sections;
  if (!rows.every((row) => isTexts(row, SECTION_PARTS))) {
    return null;
  }
  const [ar = "", en = ""] = intro;
  return {
    updatedOn,
    intro: { ar, en },
    sections: rows.map(([headingAr = "", headingEn = "", bodyAr = "", bodyEn = ""]) => ({
      heading: { ar: headingAr, en: headingEn },
      body: { ar: bodyAr, en: bodyEn },
    })),
  };
}

/** ما وافق عليه المشتري لحظة الطلب، من صفحتي النادي أو صفحتي يلا ستارت بحسب البائع: نسخة الشروط ونسخة سياسة الاسترجاع المنشورتين. */
export interface PurchaseAgreement {
  readonly termsVersion: string;
  readonly returnsVersion: string;
}
