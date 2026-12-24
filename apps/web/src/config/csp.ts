import { EMPTY_CSP_EXTENSION, type CspExtension } from "./tracking-csp";

/**
 * سياسة أمان المحتوى. السكربتات بـnonce لكل طلب (لذلك كل الصفحات تُعرض ديناميكيًا).
 * الأنماط: ملفات الموقع وما يحمل الـnonce؛ خاصية style على العناصر مسموحة
 * لأن next/image يكتبها، وهي لا تنفّذ كودًا (القرار 14 في docs/DECISIONS.md).
 * تُوسَّع القائمة صراحةً مع كل طرف ثالث يُضاف (الدفع، التحليلات، الخرائط). منصات القياس تضيف
 * مضيفاتها حين تُفعَّل فقط (`tracking`، ADMIN_A5_TRACKING §6).
 * `form-action` يبقى 'self' إلا مع Moyasar مضبوطًا وأصل صفحته المستضافة معلنًا في الإعداد: زر الدفع
 * نموذج POST يرد الخادم عليه بتحويل 303 إلى صفحة المزوّد، والمتصفح بلا JavaScript يطبّق `form-action`
 * على وجهة التحويل أيضًا.
 */
const VISION_CONNECT_ORIGINS = [
  "https://cdn.jsdelivr.net",
  "https://storage.googleapis.com",
  "blob:",
  "data:",
] as const;

export function buildCsp(
  nonce: string,
  isDevelopment: boolean,
  formActionOrigins: readonly string[] = [],
  tracking: CspExtension = EMPTY_CSP_EXTENSION,
  allowOnDeviceVision = false,
): string {
  const scriptFlags = [
    isDevelopment ? "'unsafe-eval'" : "",
    allowOnDeviceVision ? "'wasm-unsafe-eval'" : "",
  ].filter(Boolean);
  const connectExtras = allowOnDeviceVision ? VISION_CONNECT_ORIGINS : [];
  const directives = [
    "default-src 'self'",
    // React في وضع التطوير يحتاج eval لإعادة بناء مسارات الأخطاء؛ وwasm-unsafe-eval لمحلل الحركة المحلي فقط
    ["script-src 'self'", `'nonce-${nonce}'`, "'strict-dynamic'", ...scriptFlags].join(" "),
    `style-src 'self' 'nonce-${nonce}'`,
    "style-src-attr 'unsafe-inline'",
    ["img-src 'self' data: blob:", ...tracking.img].join(" "),
    "font-src 'self'",
    ["connect-src 'self'", ...tracking.connect, ...connectExtras].join(" "),
    ...(allowOnDeviceVision ? ["media-src 'self' blob:", "worker-src 'self' blob:"] : []),
    // بلا منصة تحتاج إطارًا لا يُكتب التوجيه: يرث default-src 'self' كما كان
    ...(tracking.frame.length === 0 ? [] : [["frame-src 'self'", ...tracking.frame].join(" ")]),
    "object-src 'none'",
    "base-uri 'self'",
    ["form-action 'self'", ...formActionOrigins].join(" "),
    "frame-ancestors 'none'",
  ];
  return directives.join("; ");
}

const HTTPS_ORIGIN = /^https:\/\/[a-z0-9.-]+(?::[0-9]{1,5})?$/;

/**
 * صفحة دفع Tabby بحسب منطقة الواجهة (السعودية checkout.tabby.sa):
 * docs.tabby.ai/api-reference/checkout/create-a-session. الافتراضي كافتراضي `parseBnplConfig`، والقيمة
 * خارج القائمة تعطّل Tabby هناك فلا أصل لها هنا.
 */
const DEFAULT_TABBY_API_BASE = "https://api.tabby.sa";
const TABBY_CHECKOUT_ORIGINS: ReadonlyMap<string, string> = new Map([
  ["https://api.tabby.sa", "https://checkout.tabby.sa"],
  ["https://api.tabby.ai", "https://checkout.tabby.ai"],
]);
const TAMARA_LIVE_CHECKOUT_ORIGIN = "https://checkout.tamara.co";
const TAMARA_SANDBOX_CHECKOUT_ORIGIN = "https://checkout-sandbox.tamara.co";

function hasEnvPair(
  env: Readonly<Record<string, string | undefined>>,
  a: string,
  b: string,
): boolean {
  return Boolean(env[a]?.trim()) && Boolean(env[b]?.trim());
}

function bnplFormActionOrigins(env: Readonly<Record<string, string | undefined>>): string[] {
  const out: string[] = [];
  const tabbyBase = env.TABBY_API_BASE?.trim() ?? "";
  const tabbyOrigin = TABBY_CHECKOUT_ORIGINS.get(tabbyBase || DEFAULT_TABBY_API_BASE);
  if (tabbyOrigin !== undefined && hasEnvPair(env, "TABBY_SECRET_KEY", "TABBY_MERCHANT_CODE")) {
    out.push(tabbyOrigin);
  }
  if (hasEnvPair(env, "TAMARA_API_TOKEN", "TAMARA_NOTIFICATION_TOKEN")) {
    out.push(
      env.TAMARA_SANDBOX === "true" ? TAMARA_SANDBOX_CHECKOUT_ORIGIN : TAMARA_LIVE_CHECKOUT_ORIGIN,
    );
  }
  return out;
}

/**
 * الأصول الخارجية المسموحة لوجهة النماذج، من البيئة مباشرة (الوسيط لا يحمّل إعداد الخادم).
 */
export function paymentFormActionOrigins(
  env: Readonly<Record<string, string | undefined>>,
): readonly string[] {
  const origins = bnplFormActionOrigins(env);
  const origin = env.MOYASAR_HOSTED_PAGE_ORIGIN ?? "";
  const moyasarMode = env.PAYMENTS_MODE === "test" || env.PAYMENTS_MODE === "live";
  if (moyasarMode && env.PAYMENTS_PROVIDER === "moyasar" && HTTPS_ORIGIN.test(origin)) {
    origins.unshift(origin);
  }
  return origins;
}
