import "server-only";
import { ADMIN_THROTTLE_WINDOW_MS, MAX_ADMIN_THROTTLE_KEYS } from "@/config/admin";
import { createRateLimiter, type RateLimiter } from "../rate-limit/fixed-window";

/** محاولات PIN لكل شريك (slug) في النافذة، من أي عنوان. */
export const MAX_PARTNER_PIN_ATTEMPTS_PER_SLUG = 5;
/** محاولات PIN لكل عنوان في النافذة، على أي شريك (فرع فيه أكثر من موظف خلف عنوان واحد). */
export const MAX_PARTNER_PIN_ATTEMPTS_PER_IP = 20;
/** أطول معرّف يُستعمل مفتاحًا: ما زاد يُقصّ فلا يكبر المفتاح بمدخل مختلق. */
const MAX_SLUG_KEY_LENGTH = 64;

interface PartnerLimiters {
  readonly pinByIp: RateLimiter;
  readonly pinBySlug: RateLimiter;
}

function limiter(limit: number): RateLimiter {
  // refuse كحدود دخول اللوحة: نافذة حيّة لا تُحذف، فإغراق المحدِّد بمفاتيح مختلقة لا يمحو عدّاد أحد
  const rule = { limit, windowMs: ADMIN_THROTTLE_WINDOW_MS };
  return createRateLimiter(rule, MAX_ADMIN_THROTTLE_KEYS, "refuse");
}

// على globalThis كي تشترك فيها كل حزم المسارات (كما في حدود اللوحة والشراء)
const globalForThrottle = globalThis as typeof globalThis & {
  masarPartnerLimiters?: PartnerLimiters;
};

function limiters(): PartnerLimiters {
  globalForThrottle.masarPartnerLimiters ??= {
    pinByIp: limiter(MAX_PARTNER_PIN_ATTEMPTS_PER_IP),
    pinBySlug: limiter(MAX_PARTNER_PIN_ATTEMPTS_PER_SLUG),
  };
  return globalForThrottle.masarPartnerLimiters;
}

/**
 * محاولة دخول شريك برمز PIN: تُعدّ على العنوان وعلى المعرّف (موحَّدًا) معًا، صحيحة أو لا.
 * العنوان أولًا: عنوان تجاوز حدّه لا يستهلك من نافذة شريك آخر. الحد في ذاكرة العملية (عملية خادم
 * واحدة)، ويُصفَّر بإعادة التشغيل.
 */
export function allowPartnerPinAttempt(ip: string, slug: string): boolean {
  const now = Date.now();
  const slugKey = slug.trim().toLowerCase().slice(0, MAX_SLUG_KEY_LENGTH);
  return limiters().pinByIp.consume(ip, now) && limiters().pinBySlug.consume(slugKey, now);
}
