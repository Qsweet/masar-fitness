import "server-only";
import { CHECKOUT_THROTTLE_WINDOW_MS, MAX_THROTTLE_KEYS } from "@/config/checkout";
import {
  MAX_PAYMENT_CHECKS_PER_IP,
  MAX_PAYMENT_STARTS_GLOBAL,
  MAX_PAYMENT_STARTS_PER_IP,
} from "@/config/payments";
import { createRateLimiter, type RateLimiter } from "../rate-limit/fixed-window";

const MAX_WEBHOOK_REQUESTS_PER_IP = 120;

interface PaymentLimiters {
  readonly startByIp: RateLimiter;
  readonly checkByIp: RateLimiter;
  readonly startGlobal: RateLimiter;
  readonly webhookByIp: RateLimiter;
}

function rule(limit: number) {
  return { limit, windowMs: CHECKOUT_THROTTLE_WINDOW_MS };
}

const globalForThrottle = globalThis as typeof globalThis & {
  masarPaymentLimiters?: PaymentLimiters;
};

function limiters(): PaymentLimiters {
  globalForThrottle.masarPaymentLimiters ??= {
    startByIp: createRateLimiter(rule(MAX_PAYMENT_STARTS_PER_IP), MAX_THROTTLE_KEYS),
    checkByIp: createRateLimiter(rule(MAX_PAYMENT_CHECKS_PER_IP), MAX_THROTTLE_KEYS),
    startGlobal: createRateLimiter(rule(MAX_PAYMENT_STARTS_GLOBAL), 1),
    webhookByIp: createRateLimiter(rule(MAX_WEBHOOK_REQUESTS_PER_IP), MAX_THROTTLE_KEYS),
  };
  return globalForThrottle.masarPaymentLimiters;
}

/** ضغطة «ادفع» من هذا العنوان. */
export function allowPaymentStart(ip: string): boolean {
  return limiters().startByIp.consume(ip, Date.now());
}

/** تحقق من الدفع عند العودة من هذا العنوان. تجاوز الحد يعرض الحالة المحفوظة بلا قراءة للمزوّد. */
export function allowPaymentCheck(ip: string): boolean {
  return limiters().checkByIp.consume(ip, Date.now());
}

const GLOBAL_KEY = "all";

/** السقف العام لبدء الدفع مع مزوّد حقيقي، مهما اختلفت العناوين المعلنة. */
export function allowPaymentStartGlobally(): boolean {
  return limiters().startGlobal.consume(GLOBAL_KEY, Date.now());
}

/** حماية نقطة Webhook من الإغراق وتضخيم سجلات المصادقة الفاشلة. */
export function allowWebhookFromIp(ip: string): boolean {
  return limiters().webhookByIp.consume(ip, Date.now());
}
