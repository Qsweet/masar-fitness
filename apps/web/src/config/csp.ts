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
 * الأصول الخارجية المسموحة لوجهة النماذج، من البيئة مباشرة (الوسيط لا يحمّل إعداد الخادم):
 * أصل صفحة Moyasar المستضافة، فقط مع `PAYMENTS_MODE=test` و`PAYMENTS_PROVIDER=moyasar` وأصل https
 * سليم الشكل في `MOYASAR_HOSTED_PAGE_ORIGIN`. غير ذلك قائمة فارغة، والقيمة نفسها يفحصها الإقلاع.
 */
export function paymentFormActionOrigins(
  env: Readonly<Record<string, string | undefined>>,
): readonly string[] {
  const origin = env.MOYASAR_HOSTED_PAGE_ORIGIN ?? "";
  const moyasar = env.PAYMENTS_MODE === "test" && env.PAYMENTS_PROVIDER === "moyasar";
  return moyasar && HTTPS_ORIGIN.test(origin) ? [origin] : [];
}
