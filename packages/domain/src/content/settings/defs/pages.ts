import type { SettingIssue } from "../check";
import { bool, list, localized, text, type ShapeValue } from "../spec";

/**
 * محتوى الصفحات المنظَّم: الصفحات القانونية (للنادي وليلا ستارت، أقسام بعنوان وفقرات، بلا HTML)، وصفحة
 * الموقع، وصفحات البرامج. الصفحة القانونية لا تُنشر إلا بإقرار مسجَّل هنا.
 */
const HEADING_MAX = 90;
const INTRO_MAX = 700;
const BODY_MAX = 4000;
const DATE_MAX = 10;
const LEGAL_SECTIONS_MAX = 30;
/**
 * سقف النص كله ببايتات UTF-8: قيد القاعدة `content_draft_entries_value_shape` يقبل 262144 بايتًا للقيمة،
 * والباقي لأسماء الحقول والفواصل. بلوغه خطأ واضح بجانب الأقسام بدل عطل عند الكتابة.
 */
const LEGAL_BYTES_MAX = 230_000;
/** محارف كل فئة بعد الأولى تزيد بايتًا: من بايتين، فثلاثة، فأربعة. والتهريب في JSON بايت زائد كذلك. */
const EXTRA_BYTE = [/[^\p{ASCII}]|["\\\n]/gu, /[\u{800}-\u{10FFFF}]/gu, /[\u{10000}-\u{10FFFF}]/gu];

/** طول النص كما تحفظه القاعدة (UTF-8 داخل JSON). */
function storedBytes(text: string): number {
  const extra = EXTRA_BYTE.map((pattern) => text.match(pattern)?.length ?? 0);
  const astral = extra.at(-1) ?? 0;
  // الطول بوحدات UTF-16: ما فوق U+FFFF محسوب اثنين فيُطرح أحدهما
  return text.length - astral + extra.reduce((total, count) => total + count, 0);
}

export const LEGAL_SHAPE = {
  published: bool(),
  /** شرط النشر: اعتماد المالك لصفحتي النادي (القرار 192)، ومراجعة المختص القانوني لغيرهما. */
  reviewed: bool(),
  updatedOn: text("date", DATE_MAX),
  intro: localized(INTRO_MAX, "none", { multiline: true, money: true, pasted: true }),
  sections: list(
    {
      heading: localized(HEADING_MAX, "ar", { pasted: true }),
      body: localized(BODY_MAX, "ar", { multiline: true, money: true, pasted: true }),
    },
    LEGAL_SECTIONS_MAX,
  ),
};
export type LegalSetting = ShapeValue<typeof LEGAL_SHAPE>;

function legalBytes(value: LegalSetting): number {
  const parts = [value.intro, ...value.sections.flatMap(({ heading, body }) => [heading, body])];
  return storedBytes(parts.map((part) => part.ar + part.en).join(""));
}

export function checkLegal(value: LegalSetting): SettingIssue[] {
  const issues: SettingIssue[] =
    legalBytes(value) > LEGAL_BYTES_MAX
      ? [{ field: "sections", reason: "settings.legal_too_large" }]
      : [];
  if (!value.published) {
    return issues;
  }
  if (!value.reviewed) {
    issues.push({ field: "published", reason: "settings.legal_review_required" });
  }
  if (value.updatedOn === "") {
    issues.push({ field: "updatedOn", reason: "settings.required" });
  }
  if (value.sections.length === 0) {
    issues.push({ field: "sections", reason: "settings.list_empty" });
  }
  return issues;
}

const NOTE_MAX = 240;

/** صفحة الموقع والاتجاهات: ما لا يُعرف (المواقف) يبقى فارغًا فلا يُعرض. */
export const LOCATION_SHAPE = {
  parking: localized(NOTE_MAX, "none"),
  arrival: localized(NOTE_MAX, "none"),
};
export type LocationSetting = ShapeValue<typeof LOCATION_SHAPE>;

export const PROGRAM_IDS = ["personalTraining", "rehab", "swimming"] as const;
export type ProgramId = (typeof PROGRAM_IDS)[number];
const SUMMARY_MAX = 240;
const POINT_MAX = 160;
const POINTS_MAX = 10;

/** صفحة برنامج: وصف ونقاط «ماذا يشمل». لا سعر هنا: السعر من الكتالوج حين يُضاف، وقبله عند التواصل. */
export const PROGRAM_SHAPE = {
  summary: localized(SUMMARY_MAX, "both"),
  note: localized(NOTE_MAX, "none"),
  points: list({ text: localized(POINT_MAX, "ar"), visible: bool(), pending: bool() }, POINTS_MAX),
};
export type ProgramSetting = ShapeValue<typeof PROGRAM_SHAPE>;
