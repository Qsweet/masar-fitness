import type { NextConfig } from "next";
import { ADMIN_OPEN_HEADER, ADMIN_PATH, ADMIN_SEGMENT_PATTERN } from "./src/config/admin";
import { LEGACY_TAIL_PATTERN } from "./src/config/legacy-tail";
import { CACHED_PHOTO_PATHS, PUBLIC_PHOTO_CACHE, RENAMED_PHOTOS } from "./src/config/public-photos";
import { DEFAULT_LOCALE, LOCALES } from "./src/i18n/locales";

const HSTS_MAX_AGE_SECONDS = 63_072_000; // سنتان

/** ترويسات أمنية ثابتة لكل الردود. سياسة CSP تُضاف في المرحلة 2 (انظر docs/DECISIONS.md، القرار 9). */
const SECURITY_HEADERS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  {
    key: "Strict-Transport-Security",
    value: `max-age=${String(HSTS_MAX_AGE_SECONDS)}; includeSubDomains`,
  },
];

/**
 * المقاطع الأولى التي لا تُعاد كتابتها إلى اللغة الافتراضية: اللغات نفسها والواجهات ولوحة التحكم
 * (‎/admin‎ خارج ‎[locale]‎ بتخطيط جذري خاص، ومساراتها الديناميكية تُطابَق بعد هذه القواعد)، وخرائط
 * الأقسام (‎/sitemaps/<القسم>.xml‎ مسار ديناميكي خارج ‎[locale]‎).
 */
const NON_REWRITTEN_PREFIXES = [...LOCALES, "api", "admin", "sitemaps"].join("|");

const ONLINE_CAMERA_HEADERS = [
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  // تقسيم CSS حسب ما يستورده كل مسار (القرارات 110 و140): الافتراضي كان يدمج أنماط اللوحة والحساب في
  // قطعة تحمّلها كل صفحة عامة. `graph` يغيّر ترتيب القطع، فلا تعتمد قاعدتان متساويتا الخصوصية على الترتيب.
  experimental: { cssChunking: "graph" },
  // استيراد ملف فيديو يعيد رابطه المجزّأ في ‎/_next/static/media‎، فيأخذ التخزين الدائم وحده (ENG-090)
  turbopack: { rules: { "*.mp4": { type: "asset" } } },
  reactStrictMode: true,
  poweredByHeader: false,
  images: {
    formats: ["image/avif", "image/webp"],
  },
  // الحزم الداخلية تُصدَّر كمصدر TypeScript وتُترجَم هنا
  transpilePackages: ["@masar/db", "@masar/domain", "@masar/payments", "@masar/tracking"],
  // العنوان والوصف في <head> قبل الجسم لكل زائر وزاحف (القرار 72): منذ صار الوصف يُقرأ من المحتوى
  // المنشور (استعلام صغير) كان Next سيبثّه بعد الجسم أحيانًا، فيختلف الرد بالتوقيت ويفوت الزواحف
  // ومعاينات الروابط التي لا تنفّذ JavaScript وليست في قائمته الافتراضية
  htmlLimitedBots: /.*/,
  headers() {
    return Promise.resolve([
      { source: "/:path*", headers: SECURITY_HEADERS },
      { source: "/online/:path*", headers: ONLINE_CAMERA_HEADERS },
      { source: "/:locale(ar|en)/online/:path*", headers: ONLINE_CAMERA_HEADERS },
      ...CACHED_PHOTO_PATHS.map((source) => ({ source, headers: [PUBLIC_PHOTO_CACHE] })),
    ]);
  },
  // رابط واحد معتمد لكل صفحة عربية: البادئة ‎/ar تُحوَّل تحويلًا دائمًا إلى الرابط بلا بادئة
  redirects() {
    return Promise.resolve([
      { source: `/${DEFAULT_LOCALE}`, destination: "/", permanent: true },
      // رابط قديم من متجر سلة تحت ‎/ar‎ يُترك للوسيط (proxy.ts) فيحوّله إلى وجهته في قفزة واحدة
      {
        source: `/${DEFAULT_LOCALE}/:path((?!${LEGACY_TAIL_PATTERN}).*)`,
        destination: "/:path",
        permanent: true,
      },
    ]);
  },
  // العربية تُخدَّم بلا بادئة: كل مسار لا يبدأ بلغة يُخدَّم داخليًا من ‎/ar/...‎ دون تغيير الرابط.
  // afterFiles: الملفات والمسارات الثابتة (robots.txt، الواجهات) تُطابَق أولًا.
  rewrites() {
    return Promise.resolve({
      // لوحة التحكم بلا علامة الوسيط (مغلقة، أو ‎/Admin‎ أو ‎/%61dmin‎: النمط يشمل كل كتابة)
      // تُخدَّم كأي مسار مجهول من اللغة الافتراضية، قبل ملفات اللوحة نفسها: 404 العامة لا غير.
      beforeFiles: [
        ...RENAMED_PHOTOS,
        {
          source: `/:admin(${ADMIN_SEGMENT_PATTERN})/:path*`,
          missing: [{ type: "header", key: ADMIN_OPEN_HEADER }],
          destination: `/${DEFAULT_LOCALE}${ADMIN_PATH}/:path*`,
        },
      ],
      afterFiles: [
        { source: "/", destination: `/${DEFAULT_LOCALE}` },
        {
          source: `/:path((?!(?:${NON_REWRITTEN_PREFIXES})(?:/|$)).*)`,
          destination: `/${DEFAULT_LOCALE}/:path`,
        },
      ],
      fallback: [],
    });
  },
};

export default nextConfig;
