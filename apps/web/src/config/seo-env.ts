/**
 * إعدادات محركات البحث من البيئة (القراران 106 و107): مفتاح IndexNow ورموز التحقق من ملكية الموقع.
 * وحدة بلا اعتماديات ليقرأها الوسيط (`proxy.ts`) ومحلل البيئة معًا. القيم ليست أسرارًا بطبيعتها
 * (تُنشر في الموقع)، لكنها تخص نطاقًا بعينه، فمكانها بيئة الخادم لا المستودع.
 */

/** IndexNow (indexnow.org/documentation): 8–128 محرفًا من a-z وA-Z و0-9 والشرطة. */
const INDEXNOW_KEY_SHAPE = /^[A-Za-z0-9-]{8,128}$/;

/** رموز التحقق تُكتب في سمة `content` لوسم meta: محارف آمنة بطول محدود، لا تخمين لصيغة كل محرك. */
const VERIFICATION_SHAPE = /^[A-Za-z0-9_-]{1,128}$/;

export function isIndexNowKey(value: string): boolean {
  return INDEXNOW_KEY_SHAPE.test(value);
}

export function isVerificationToken(value: string): boolean {
  return VERIFICATION_SHAPE.test(value);
}

export const VERIFICATION_VARIABLES = [
  "GOOGLE_SITE_VERIFICATION",
  "BING_SITE_VERIFICATION",
  "YANDEX_SITE_VERIFICATION",
] as const;
export type VerificationVariable = (typeof VERIFICATION_VARIABLES)[number];

/**
 * مسار ملف مفتاح IndexNow في جذر الموقع (‎/<المفتاح>.txt‎)، أو null حين لا يُخدَّم: الفهرسة مغلقة، أو
 * المفتاح غير مضبوط أو بصيغة مرفوضة. المعاينة لا تعلن مفتاحًا أبدًا.
 */
export function indexNowKeyPath(indexable: boolean, rawKey: string | undefined): string | null {
  if (!indexable || rawKey === undefined || !isIndexNowKey(rawKey)) {
    return null;
  }
  return `/${rawKey}.txt`;
}
