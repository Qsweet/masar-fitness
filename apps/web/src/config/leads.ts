/**
 * طلبات الزوار المحفوظة (القرار 162): حدود حقول النموذجين كما هي في الواجهة، وحدود المحاولات.
 * لا رقم جديد هنا: حدّا المحاولات هما حدّا نموذج الشراء القائمان (`config/checkout.ts`) بنطاق خاص، فلا
 * يستهلك نموذج من حصة الآخر.
 */
import type { AuthLimitRule } from "./auth-limits";
import {
  CHECKOUT_THROTTLE_WINDOW_MS,
  MAX_CHECKOUT_SUBMITS_PER_IP,
  MAX_CHECKOUT_SUBMITS_PER_MOBILE,
} from "./checkout";

/** تكفي اسمًا ورقمًا ورسالة قصيرة، وتمنع رابط واتساب طويلًا بلا داعٍ. */
export const LEAD_MAX_NAME = 80;
export const LEAD_MAX_MOBILE = 20;
export const LEAD_MAX_MESSAGE = 600;

export const LEAD_LIMITS = {
  ipWindow: {
    scope: "lead.submit.ip",
    limit: MAX_CHECKOUT_SUBMITS_PER_IP,
    windowMs: CHECKOUT_THROTTLE_WINDOW_MS,
  },
  mobileWindow: {
    scope: "lead.submit.mobile",
    limit: MAX_CHECKOUT_SUBMITS_PER_MOBILE,
    windowMs: CHECKOUT_THROTTLE_WINDOW_MS,
  },
} as const satisfies Readonly<Record<string, AuthLimitRule>>;

/** أقصى انتظار لحفظ الاستفسار قبل فتح واتساب: الحفظ لا يحجز الزائر عن قناته الأساسية. */
export const CONTACT_SAVE_TIMEOUT_MS = 3_000;

/** أقصى صفوف قائمة اللوحة في الصفحة الواحدة. */
export const LEADS_LIST_LIMIT = 100;
