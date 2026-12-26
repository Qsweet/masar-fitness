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
  /**
   * حد يومي للعنوان (مراجعة القرار 162): عنوان واحد لا يملأ السقف اليومي للنادي ولا يسأل عن أرقام كثيرة.
   * 15 في اليوم: فوق ما يرسله زائر أو بيت واحد، ودون السقف بكثير.
   */
  ipDay: { scope: "lead.submit.ip.day", limit: 15, windowMs: 86_400_000 },
  mobileWindow: {
    scope: "lead.submit.mobile",
    limit: MAX_CHECKOUT_SUBMITS_PER_MOBILE,
    windowMs: CHECKOUT_THROTTLE_WINDOW_MS,
  },
} as const satisfies Readonly<Record<string, AuthLimitRule>>;

/** أقصى انتظار لحفظ الاستفسار قبل فتح واتساب: الحفظ لا يحجز الزائر عن قناته الأساسية. */
export const CONTACT_SAVE_TIMEOUT_MS = 3_000;

/** صفوف قائمة اللوحة في الصفحة الواحدة. */
export const LEADS_PAGE_SIZE = 50;

/**
 * سقف ما يُحفظ للنادي في أربع وعشرين ساعة: حاجز إغراق لا قاعدة عمل (حد العنوان وحده يتجاوزه من يوزّع
 * عناوينه). قيمة هندسية فوق أي يوم حقيقي بكثير؛ إن بُلغت فالحدث `lead.daily_cap_reached` خطأ يستدعي نظرًا.
 */
export const LEAD_DAILY_CAP_PER_CLUB = 500;
export const LEAD_DAILY_CAP_WINDOW_MS = 86_400_000;
/** حدث `lead.daily_cap_reached` يُسجَّل مرة في الساعة على الأكثر لكل عملية خادم: لا يغرق السجل. */
export const LEAD_DAILY_CAP_LOG_INTERVAL_MS = 3_600_000;
