import "server-only";
import { createHmac, randomBytes } from "node:crypto";
import {
  consumeRateLimit,
  purgeExpiredRateLimits,
  releaseRateLimit,
  type RateLimitKey,
} from "@masar/db";
import type { AuthLimitRule } from "@/config/auth-limits";
import { getDb } from "../db";
import { getEnv } from "../env";
import { logger } from "../logger";
import { previewShortcutsAllowed } from "../preview-mode";

/** فصل المجال: مفتاح اللوحة نفسه يشفّر أسرارها ويوقّع جلسات الشريك، فبصمة هنا لا تصلح لغير العدّ. */
const HASH_CONTEXT = "masar.rate-limit.v1";
const FIELD_SEPARATOR = "\u0000";
const KEY_BYTES = 32;

/** مفتاح عشوائي لعملية معاينة مثبتة بلا `ADMIN_SECRET_KEY`: العدّ يعمل ولا يصمد لإعادة التشغيل. */
const globalForKey = globalThis as typeof globalThis & { masarRateLimitPreviewKey?: Uint8Array };

/**
 * مفتاح البصمة: `ADMIN_SECRET_KEY`. غيابه خارج معاينة مثبتة `null`، فتُرفض كل محاولة مصادقة (إغلاق عند
 * الفشل): لا بصمة بلا مفتاح، لأن بصمة جوال سعودي بلا مفتاح تُكشف بالتجربة في ثوانٍ.
 */
function hashingKey(): Uint8Array | null {
  const key = getEnv().ADMIN_SECRET_KEY;
  if (key !== null) {
    return key;
  }
  if (!previewShortcutsAllowed()) {
    return null;
  }
  globalForKey.masarRateLimitPreviewKey ??= new Uint8Array(randomBytes(KEY_BYTES));
  return globalForKey.masarRateLimitPreviewKey;
}

function keyWith(key: Uint8Array, scope: string, subject: string): RateLimitKey {
  const subjectHash = createHmac("sha256", key)
    .update([HASH_CONTEXT, scope, subject].join(FIELD_SEPARATOR))
    .digest("hex");
  return { scope, subjectHash };
}

/** مفتاح عدّاد صاحبه (عنوان أو جوال أو بريد أو معرّف): بصمة HMAC لا النص. يرمي بلا مفتاح. */
export function rateLimitKey(rule: AuthLimitRule, subject: string): RateLimitKey {
  const key = hashingKey();
  if (key === null) {
    throw new Error("rate_limit.key_missing");
  }
  return keyWith(key, rule.scope, subject);
}

/**
 * نطاق عدّادات الزوج لصاحب حساب: بصمة الحساب جزء من النطاق، والعنوان هو المعدود داخله. فتُقرأ وتُمحى كل
 * أزواج الحساب معًا دون معرفة العناوين.
 */
export function pairScope(rule: AuthLimitRule, account: string): string {
  return `${rule.scope}:${rateLimitKey(rule, account).subjectHash}`;
}

export interface LimitStep {
  readonly rule: AuthLimitRule;
  readonly subject: string;
  /** حد الزوج: يُعدّ `subject` (العنوان) داخل هذا الحساب وحده. */
  readonly account?: string;
}

function stepKey({ rule, subject, account }: LimitStep): RateLimitKey {
  return account === undefined
    ? rateLimitKey(rule, subject)
    : rateLimitKey({ ...rule, scope: pairScope(rule, account) }, subject);
}

export interface LimitLease {
  readonly key: RateLimitKey;
  readonly windowEndsAt: Date;
  /** هل هذه آخر محاولة مسموحة في نافذتها؟ */
  readonly exhausted: boolean;
}

export type LimitOutcome =
  | { readonly allowed: true; readonly leases: readonly LimitLease[] }
  /** `scope` الحد الذي رفض، أو null حين تعطّل المحدِّد نفسه. */
  | { readonly allowed: false; readonly scope: string | null };

export type LimitRefusal = "unavailable" | "daily" | "short";

/** ما يُقال لمن رُفض: عطل عندنا، أو حد 24 ساعة، أو حد قصير. نطاقات 24 ساعة تنتهي بـ`.day`. */
export function limitRefusal(scope: string | null): LimitRefusal {
  if (scope === null) return "unavailable";
  return scope.endsWith(".day") ? "daily" : "short";
}

async function purgeQuietly(now: Date): Promise<void> {
  try {
    await purgeExpiredRateLimits(getDb(), now);
  } catch (error) {
    // التنظيف لا يغيّر القرار: ما بقي يأخذه النداء التالي
    logger.warn("rate_limit.purge_failed", { error });
  }
}

/**
 * يحجز محاولة على كل حد بالترتيب، ويتوقف عند أول رفض: العنوان أولًا، فعنوان تجاوز حدّه لا يستهلك من
 * حد صاحب الحساب. المحاولة المرفوضة تردّ ما حجزته من الحدود السابقة: لم تصل إلى فحص ولا إرسال، ولو بقيت
 * معدودة لاستهلكت حد شبكة كاملة وأبطلت فك القفل من اللوحة. كل حجز ذرّي في القاعدة. عطل القاعدة أو غياب المفتاح رفض (إغلاق عند الفشل)، ويُسجَّل
 * بلا صاحب المحاولة.
 */
export async function consumeLimits(
  steps: readonly LimitStep[],
  now: Date = new Date(),
): Promise<LimitOutcome> {
  const leases: LimitLease[] = [];
  try {
    for (const step of steps) {
      const { rule } = step;
      const key = stepKey(step);
      const hit = await consumeRateLimit(getDb(), key, rule, now);
      if (hit === null) {
        await releaseLimits(leases);
        return { allowed: false, scope: rule.scope };
      }
      leases.push({ key, windowEndsAt: hit.windowEndsAt, exhausted: hit.hits >= rule.limit });
      if (rule.warnWhenReached === true && hit.hits === rule.limit) {
        logger.warn("rate_limit.address_cap_reached", { scope: rule.scope, limit: rule.limit });
      }
      if (hit.hits === 1) {
        await purgeQuietly(now);
      }
    }
    return { allowed: true, leases };
  } catch (error) {
    logger.error("rate_limit.unavailable", { error });
    return { allowed: false, scope: null };
  }
}

/** يرد حجوزات محاولة نجحت، فالعدّاد للفاشلة وحدها. فشل الرد لا يفسد النجاح: يبقى العدّ أشد. */
export async function releaseLimits(leases: readonly LimitLease[]): Promise<void> {
  try {
    for (const { key, windowEndsAt } of leases) {
      await releaseRateLimit(getDb(), key, windowEndsAt);
    }
  } catch (error) {
    logger.warn("rate_limit.release_failed", { error });
  }
}
