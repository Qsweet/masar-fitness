import type { TrialGoal, TrialSlot } from "@masar/domain";
import type { Locale } from "@/i18n/locales";

/**
 * نصوص قائمتي نموذج التجربة بمفاتيحها: النموذج يعرض النص ويرسل المفتاح، واللوحة تعرض العربي للمفتاح
 * المحفوظ (القرار 162). النصوص هي نصوص النموذج كما كانت، نُقلت من المكوّن بلا تغيير.
 */
export const TRIAL_GOAL_LABELS: Readonly<Record<Locale, Readonly<Record<TrialGoal, string>>>> = {
  ar: {
    fat_loss: "حرق الدهون واللياقة",
    muscle: "بناء العضل والقوة",
    recovery: "التأهيل والاستشفاء",
    personal_training: "التدريب الشخصي (PT)",
  },
  en: {
    fat_loss: "Fat loss & fitness",
    muscle: "Muscle & strength",
    recovery: "Recovery & mobility",
    personal_training: "Personal Training (PT)",
  },
};

export const TRIAL_SLOT_LABELS: Readonly<Record<Locale, Readonly<Record<TrialSlot, string>>>> = {
  ar: {
    morning: "الصباح (6ص – 12م)",
    afternoon: "العصر (1م – 5م)",
    evening: "المساء (5م – 10م)",
  },
  en: {
    morning: "Morning (6am – 12pm)",
    afternoon: "Afternoon (1pm – 5pm)",
    evening: "Evening (5pm – 10pm)",
  },
};

/**
 * ترتيب العرض، محليًا: مكوّن المتصفح لا يستورد `@masar/domain` وقت التشغيل (حجم حزمة الصفحة العامة)،
 * و`satisfies` يُسقط البناء إن خالف مفاتيح النطاق.
 */
export const TRIAL_GOAL_ORDER = [
  "fat_loss",
  "muscle",
  "recovery",
  "personal_training",
] as const satisfies readonly TrialGoal[];
export const TRIAL_SLOT_ORDER = [
  "morning",
  "afternoon",
  "evening",
] as const satisfies readonly TrialSlot[];
