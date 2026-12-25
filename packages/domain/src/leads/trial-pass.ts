import { lastMobileDigits, type SaudiMobile } from "../saudi-mobile";

/** نوعا طلب الزائر المحفوظ (القرار 162). */
export const LEAD_KINDS = ["trial", "contact"] as const;
export type LeadKind = (typeof LEAD_KINDS)[number];

/** مفاتيح قائمتي نموذج التجربة المجانية بترتيب عرضهما؛ النصوص في الواجهة والمحفوظ المفتاح. */
export const TRIAL_GOALS = ["fat_loss", "muscle", "recovery", "personal_training"] as const;
export type TrialGoal = (typeof TRIAL_GOALS)[number];
export const TRIAL_SLOTS = ["morning", "afternoon", "evening"] as const;
export type TrialSlot = (typeof TRIAL_SLOTS)[number];

/** مفاتيح «ما الذي يهمك؟» في نموذج الاستفسار؛ نصوصها محتوى يُعدَّل من اللوحة، والمحفوظ المفتاح. */
export const CONTACT_INTERESTS = [
  "membership",
  "personalTraining",
  "rehab",
  "swimming",
  "friends",
] as const;
export type ContactInterest = (typeof CONTACT_INTERESTS)[number];

export const TRIAL_PASS_PREFIX = "MSR-DAY-";
const TRIAL_PASS_DIGITS = 4;
/** شكل الرمز كما يراه الزائر ويكتبه الاستقبال في البحث. */
export const TRIAL_PASS_PATTERN = /^MSR-DAY-\d{4}$/;

/**
 * رمز تذكرة التجربة: البادئة ثم آخر أربعة أرقام من الجوال، كما كان يظهر للزائر. ليس سرًّا ولا فريدًا:
 * قيمته أن الخادم يحفظه مع الاسم والجوال، فيطابقه الاستقبال بسجل لا بكلمة الزائر.
 */
export function trialPassCode(mobile: SaudiMobile): string {
  return `${TRIAL_PASS_PREFIX}${lastMobileDigits(mobile, TRIAL_PASS_DIGITS)}`;
}

const DAY_MS = 86_400_000;
/** قرار المالك (2026-12-25): التذكرة صالحة سبعة أيام من إصدارها، وتجربة واحدة لكل رقم جوال. */
export const TRIAL_PASS_VALID_DAYS = 7;
/** قرار المالك (2026-12-25): طلبات الزوار تُحفظ سنة ثم تُحذف آليًا؛ بعدها يطلب الرقم نفسه من جديد. */
export const LEAD_RETENTION_DAYS = 365;

export function trialPassExpiry(issuedAt: Date): Date {
  return new Date(issuedAt.getTime() + TRIAL_PASS_VALID_DAYS * DAY_MS);
}

/** أقدم وقت إنشاء يبقى محفوظًا عند `now`. */
export function leadRetentionCutoff(now: Date): Date {
  return new Date(now.getTime() - LEAD_RETENTION_DAYS * DAY_MS);
}
