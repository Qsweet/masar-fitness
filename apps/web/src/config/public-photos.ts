/**
 * صور `public/` بأسمائها كاملة (EA-038): تُخزَّن عند الزائر يومًا. القائمة حرفية لا نمط بالامتداد: مسار مثل
 * ‎/online/x.webp‎ بلا ملف صفحة HTML من بوابة يلا ستارت، وتلك تبقى `private, no-store`. اختبار
 * `public-photos.test.ts` يطابقها بالمجلد.
 */
export const PUBLIC_PHOTOS = [
  "/online/first-day-mobile.webp",
  "/online/first-day.webp",
  "/online/masar-studio.webp",
  "/online/member-athlete.webp",
  "/online/member-row.webp",
  "/online/og-yalla-start.jpg",
  "/online/training.webp",
  "/online/twin-back.jpg",
  "/online/twin-female-back.jpg",
  "/online/twin-female-front.jpg",
  "/online/twin-front.jpg",
  "/online/yalla-start-digital-twin.jpg",
  "/online/yalla-start-hero-pro.jpg",
  "/online/yalla-start-lab-scan.jpg",
  "/online/yalla-start-lime-holo-hero.jpg",
  "/online/yalla-start-lime-torso-ai.jpg",
  "/online/yalla-start-motion-mobile.webp",
  "/online/yalla-start-motion.webp",
  "/online/yalla-start-squat-twin.jpg",
  "/online/yalla-start-table.webp",
  "/store/perk-apparel.jpg",
  "/store/perk-coffee.jpg",
  "/store/perk-labs.jpg",
  "/store/perk-meals.jpg",
  "/store/perk-nutrition.jpg",
  "/store/perk-recovery.jpg",
] as const;

/**
 * اسمان قديمان في أنماط لوحة العضو (`features/online` و`member-shell.css`) لصورتين صارتا WebP (من 2.09MB
 * و1.86MB إلى 0.16 و0.24). يُحذف السطران حين تُحدَّث الأنماط.
 */
export const RENAMED_PHOTOS = [
  { source: "/online/member-athlete.png", destination: "/online/member-athlete.webp" },
  { source: "/online/member-row.png", destination: "/online/member-row.webp" },
] as const;

/**
 * يوم ثم تحديث في الخلفية أسبوعًا: الاسم ثابت بلا بصمة، فلا `immutable`، وصورة تُستبدل بالاسم نفسه تصل
 * الزائر العائد خلال يوم.
 */
export const PUBLIC_PHOTO_CACHE = {
  key: "Cache-Control",
  value: "public, max-age=86400, stale-while-revalidate=604800",
} as const;

export const CACHED_PHOTO_PATHS: readonly string[] = [
  ...PUBLIC_PHOTOS,
  ...RENAMED_PHOTOS.map((photo) => photo.source),
];

const PATHS: ReadonlySet<string> = new Set(CACHED_PHOTO_PATHS);

export function isPublicPhoto(pathname: string): boolean {
  return PATHS.has(pathname);
}
