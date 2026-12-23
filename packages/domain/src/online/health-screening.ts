import type { FemaleStage, OnlineGender } from "./profile";

/** إجابة فحص سلامة بعد تفسيرها. ما لا نعرف معناه يُمرَّر `undefined` فلا يفتح شيئًا. */
export type ScreeningAnswer = "clear" | "risk" | "undisclosed";

export type HealthClearance =
  /** إجابات مكتملة بلا أي خطر: الحالة الوحيدة التي تفتح التمرين. */
  | "cleared"
  /** الفحص ناقص (ومنه الجنس) أو محذوف أو غير مؤكَّد. */
  | "incomplete"
  /** خطر معلن أو «أفضل عدم الإجابة»: مغلق حتى يغيّر المشترك إجابته. */
  | "review";

export interface HealthScreeningFacts {
  /** هل أكّد المشترك إجاباته في صفحة المراجعة؟ يزول التأكيد مع حذف الملف. */
  readonly completed: boolean;
  /** إجابة المشترك عن سؤال الجنس في الفحص وحدها، لا الهوية البصرية ولا قيمة افتراضية. */
  readonly sex: OnlineGender | undefined;
  readonly safety: ScreeningAnswer | undefined;
  readonly pregnancy: ScreeningAnswer | undefined;
  readonly femaleStage: FemaleStage | undefined;
}

function hasUnresolvedRisk(facts: HealthScreeningFacts): boolean {
  // إجابة الحمل والمرحلة تُحسبان أيًّا كان الجنس: تغيير إجابته لا يرفع الحجب.
  return (
    facts.safety !== "clear" ||
    (facts.pregnancy !== undefined && facts.pregnancy !== "clear") ||
    (facts.femaleStage !== undefined && facts.femaleStage !== "standard")
  );
}

/** بوابة السلامة البدنية: مغلقة ما لم تثبت كل الشروط (القرار 142). */
export function resolveHealthClearance(facts: HealthScreeningFacts): HealthClearance {
  const pregnancyMissing = facts.sex !== "male" && facts.pregnancy === undefined;
  if (
    !facts.completed ||
    facts.sex === undefined ||
    facts.safety === undefined ||
    pregnancyMissing
  ) {
    return "incomplete";
  }
  return hasUnresolvedRisk(facts) ? "review" : "cleared";
}
