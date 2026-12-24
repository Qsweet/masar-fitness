import { healthGateText } from "@/i18n/dictionaries/health-screening-ar";

/** ملفات مشتركين ومسوحات لاختبار بوابة السلامة البدنية. */
const COMMON = {
  goal: "حرق الدهون",
  routine: "عمل",
  wake: "07:00",
  sleep: "22:00",
  breakfast: "08:00",
  lunch: "13:00",
  dinner: "19:00",
  snacks: "لا",
  foods: ["بيض"],
  avoid: [],
  allergy: "لا",
  intolerance: "لا",
  cooking: "30",
  training: "17:00",
  days: ["أحد"],
  equipment: "بدون أدوات",
  experience: "مبتدئ",
};
/** كل مدخلات أهداف التغذية موجودة، فغياب الرقم عند المحجوب سببه البوابة لا نقص البيانات. */
const BODY = { ageBracket: "31_45", dailyActivity: "active" };
const purchase = { ...COMMON, ...BODY, gender: "male", femaleStage: "standard" };
/** أكمل الاستبيان قبل إضافة سؤال الجنس، و«male» هويته الافتراضية لا إجابته. */
export const beforeQuestions = { ...purchase, safety: "لا" };
const { safety, ...unanswered } = { ...beforeQuestions, sex: "male" };
export const MAN = { ...unanswered, safety };
/** أجابت «أنثى» ولم تصل إلى سؤال الحمل. */
export const womanUnasked = { ...MAN, gender: "female", sex: "female" };
export const WOMAN = { ...womanUnasked, pregnancy: "none" };

const at = "2026-12-23T00:00:00.000Z";
export const bodyScan = {
  overallScore: 80,
  postureGradeAr: "جيد",
  shoulderToHipRatio: 1.2,
  topPriorityAr: "الكتف",
  capturedAtIso: at,
};
export const formScan = {
  exerciseNameAr: "سكوات",
  averageScore: 80,
  totalReps: 5,
  peakSpeedDropPct: 10,
  capturedAtIso: at,
};
export const pulse = { bpm: 70, hrvMs: 40, readinessLabelAr: "جيد", capturedAtIso: at };
type Blocked = readonly [string, Record<string, unknown> | null, boolean, string];

/** الملف، وهل أُكّد الاستبيان، والنص الذي يراه المشترك. */
export const BLOCKED: readonly Blocked[] = [
  ["بلا ملف", null, false, healthGateText.incomplete],
  ["ملف الشراء بلا استبيان", { gender: "male" }, false, healthGateText.incomplete],
  ["سؤال الإصابة بلا إجابة", unanswered, true, healthGateText.incomplete],
  ["لم يؤكد إجاباته", MAN, false, healthGateText.incomplete],
  ["مشترك سابق لم يُسأل عن جنسه", beforeQuestions, true, healthGateText.incomplete],
  ["أنثى لم تُسأل عن الحمل", womanUnasked, true, healthGateText.incomplete],
  ["إجابة حمل بنص لا مفتاح", { ...WOMAN, pregnancy: "حامل" }, true, healthGateText.incomplete],
  ["«نعم»", { ...MAN, safety: "نعم" }, true, healthGateText.review],
  ["«أفضل عدم الإجابة»", { ...MAN, safety: "أفضل عدم الإجابة" }, true, healthGateText.review],
  ["حامل", { ...WOMAN, pregnancy: "pregnant" }, true, healthGateText.review],
  ["بعد الولادة", { ...WOMAN, pregnancy: "postpartum" }, true, healthGateText.review],
  ["لم تفصح عن الحمل", { ...WOMAN, pregnancy: "undisclosed" }, true, healthGateText.review],
  ["حامل من الدفع أو الحساب", { ...WOMAN, femaleStage: "pregnant" }, true, healthGateText.review],
];
