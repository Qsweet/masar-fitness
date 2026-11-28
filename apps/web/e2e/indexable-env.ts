/**
 * بيئة خادم «الفهرسة مفتوحة» في اختبارات المتصفح: قيم اختبار ثابتة ليست أسرارًا ولا تخص نطاقًا حقيقيًا.
 * لا يُرسل إشعار IndexNow منه: الإشعار يتبع نشرًا من اللوحة، واللوحة مغلقة على هذا الخادم.
 */
export const INDEXABLE_ENV = {
  SITE_INDEXABLE: "true",
  INDEXNOW_KEY: "e2e-indexnow-key-0123456789abcdef",
  GOOGLE_SITE_VERIFICATION: "e2e-google-token",
  BING_SITE_VERIFICATION: "E2EBINGTOKEN0123",
} as const;
