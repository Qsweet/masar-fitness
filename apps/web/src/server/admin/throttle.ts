import "server-only";
import {
  ADMIN_THROTTLE_WINDOW_MS,
  MAX_ADMIN_THROTTLE_KEYS,
  MAX_MANUAL_SETTLE_ATTEMPTS_PER_STAFF,
  MAX_PHONE_LOOKUPS_PER_STAFF,
  MAX_PHONE_REVEALS_PER_STAFF,
  MAX_TRACKING_TESTS_PER_STAFF,
} from "@/config/admin";
import { STAFF_LIMITS } from "@/config/auth-limits";
import { MAX_UPLOADS_PER_STAFF } from "@/config/media-library";
import { addressSubject } from "../http/client-ip";
import { createRateLimiter, type RateLimiter } from "../rate-limit/fixed-window";
import { consumeLimits } from "../rate-limit/shared";

interface AdminLimiters {
  readonly phoneLookupByStaff: RateLimiter;
  readonly phoneRevealByStaff: RateLimiter;
  readonly manualSettleByStaff: RateLimiter;
  readonly mediaUploadByStaff: RateLimiter;
  readonly trackingTestByStaff: RateLimiter;
}

function limiter(limit: number): RateLimiter {
  // refuse: نافذة حيّة لا تُحذف لإفساح مكان، فإغراق المحدِّد بمفاتيح مختلقة لا يمحو عدّاد أحد
  const rule = { limit, windowMs: ADMIN_THROTTLE_WINDOW_MS };
  return createRateLimiter(rule, MAX_ADMIN_THROTTLE_KEYS, "refuse");
}

// على globalThis كي تشترك فيها كل حزم المسارات (كما في حدود الشراء)
const globalForThrottle = globalThis as typeof globalThis & {
  masarAdminLimiters?: AdminLimiters;
};

function limiters(): AdminLimiters {
  globalForThrottle.masarAdminLimiters ??= {
    phoneLookupByStaff: limiter(MAX_PHONE_LOOKUPS_PER_STAFF),
    phoneRevealByStaff: limiter(MAX_PHONE_REVEALS_PER_STAFF),
    manualSettleByStaff: limiter(MAX_MANUAL_SETTLE_ATTEMPTS_PER_STAFF),
    mediaUploadByStaff: limiter(MAX_UPLOADS_PER_STAFF),
    trackingTestByStaff: limiter(MAX_TRACKING_TESTS_PER_STAFF),
  };
  return globalForThrottle.masarAdminLimiters;
}

/**
 * محاولة دخول: تُعدّ على العنوان وعلى البريد المكتوب (موحَّدًا) معًا، صحيحة أو لا. العدّ في القاعدة
 * (EA-008): يصمد لإعادة التشغيل، وتعطّله يرفض المحاولة. قفل الحساب طبقة مستقلة فوقه.
 */
export async function allowLoginAttempt(ip: string, email: string): Promise<boolean> {
  // العنوان أولًا: عنوان تجاوز حدّه لا يستهلك من نافذة البريد
  const outcome = await consumeLimits([
    { rule: STAFF_LIMITS.loginIp, subject: addressSubject(ip) },
    { rule: STAFF_LIMITS.loginEmail, subject: email },
  ]);
  return outcome.allowed;
}

/** محاولة رمز خطوة ثانية أو رمز استرجاع: حد مستقل عن حد الدخول، على العنوان وعلى الحساب. */
export async function allowMfaAttempt(ip: string, staffId: string): Promise<boolean> {
  const outcome = await consumeLimits([
    { rule: STAFF_LIMITS.mfaIp, subject: addressSubject(ip) },
    { rule: STAFF_LIMITS.mfaStaff, subject: staffId },
  ]);
  return outcome.allowed;
}

/**
 * فحص كلمة المرور الحالية في «حسابي»: حد لكل حساب، فجلسة مسروقة لا تخمّن الكلمة بلا حد. لا يدخل قفل
 * الحساب: صاحب جلسة مسروقة لا يُعطى وسيلة لقفل صاحبها خارج اللوحة.
 */
export async function allowCurrentPasswordCheck(staffId: string): Promise<boolean> {
  return (await consumeLimits([{ rule: STAFF_LIMITS.currentPassword, subject: staffId }])).allowed;
}

/**
 * حدود إجراءات المبيعات لكل موظف (ADMIN_A2_SALES §11): البحث بالجوال الكامل، وكشفه، وتسجيل الدفع
 * اليدوي. في ذاكرة العملية كسائر الحدود: تكفي لموظف مسجَّل الدخول ومدقَّق، وتُصفَّر بإعادة التشغيل.
 */
export function allowPhoneLookup(staffId: string): boolean {
  return limiters().phoneLookupByStaff.consume(staffId, Date.now());
}

export function allowPhoneReveal(staffId: string): boolean {
  return limiters().phoneRevealByStaff.consume(staffId, Date.now());
}

export function allowManualSettle(staffId: string): boolean {
  return limiters().manualSettleByStaff.consume(staffId, Date.now());
}

/** حدث اختبار إلى منصة قياس: طلب خارجي حقيقي، فحدّ لكل موظف ناجحًا أو مرفوضًا. */
export function allowTrackingTest(staffId: string): boolean {
  return limiters().trackingTestByStaff.consume(staffId, Date.now());
}

/** رفع صورة إلى المكتبة (ADMIN_A3_SLIDER §6.1): إعادة الترميز ثقيلة، فحدّ لكل موظف ناجحًا أو مرفوضًا. */
export function allowMediaUpload(staffId: string): boolean {
  return limiters().mediaUploadByStaff.consume(staffId, Date.now());
}
