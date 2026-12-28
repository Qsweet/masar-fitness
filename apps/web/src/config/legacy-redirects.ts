import { LEGAL_ROUTES, PROGRAM_ROUTES, ROUTES } from "./routes";

/**
 * خريطة تحويل روابط الموقع القديم (متجر سلة، docs/research/OLD_SITE_GAP.md §ج) إلى الموقع الجديد:
 * جدول مطبوع النوع في الكود، لا إعداد في اللوحة (خطأ واحد فيه يهدم ترتيب البحث)، ولكل سطر اختبار.
 * المطابقة على **المعرّف الرقمي** في آخر المسار لا على النص: روابط سلة عربية مرمّزة بصيغ متعددة للمعرّف
 * نفسه (`--`، `+`، أسماء قديمة، بادئة `/en`). الوجهة قائمة مرتبة: أول وجهة حية الآن تُختار، والأخيرة حية
 * دائمًا (صفحة لم تُنشر بعد كالشروط، أو مدونة بلا مقال منشور، تُحوَّل إلى أقرب أب حي).
 */
export type LegacyKind = "product" | "page" | "category" | "article" | "tag";

/** وجهات بترتيب الأفضلية؛ الأخيرة حية دائمًا. */
export type LegacyTargets = readonly [string, ...string[]];

export interface LegacyRedirect {
  readonly kind: LegacyKind;
  /** المعرّف الرقمي في رابط سلة. */
  readonly id: string;
  readonly to: LegacyTargets;
  /** ما كانه الرابط في الموقع القديم. */
  readonly was: string;
}

const HOME = ROUTES.home;
const PLANS = ROUTES.memberships;
const PT: LegacyTargets = [PROGRAM_ROUTES.personalTraining];
const REHAB: LegacyTargets = [PROGRAM_ROUTES.rehab];
const SWIM: LegacyTargets = [PROGRAM_ROUTES.swimming];
/** الصفحتان القانونيتان لا تُفتحان حتى ينشرهما المالك: قبلها صفحة الاشتراكات. */
const TERMS: LegacyTargets = [LEGAL_ROUTES.terms, PLANS];
const RETURNS: LegacyTargets = [LEGAL_ROUTES.returns, PLANS];
/** المدونة بلا مقال منشور تردّ 404: قبلها الرئيسية. المقالان القديمان لم يُنقلا (مرحلة المدونة). */
const BLOG: LegacyTargets = [ROUTES.blog, HOME];
const GUIDE: LegacyTargets = ["/blog/choose-gym-membership-duration-buraidah", PLANS];

const page = (id: string, to: LegacyTargets, was: string): LegacyRedirect => ({
  kind: "page",
  id,
  to,
  was,
});
const product = (id: string, to: LegacyTargets, was: string): LegacyRedirect => ({
  kind: "product",
  id,
  to,
  was,
});
const category = (id: string, to: LegacyTargets, was: string): LegacyRedirect => ({
  kind: "category",
  id,
  to,
  was,
});

const PAGES: readonly LegacyRedirect[] = [
  page("41356177", ["/#about"], "من نحن"),
  page("821249906", ["/#contact"], "اتصل بنا"),
  page("874213302", [ROUTES.location], "موقعنا"),
  page("1822549833", ["/#faq"], "الأسئلة الشائعة"),
  page("1134002032", GUIDE, "دليل الشراء"),
  page("531594692", TERMS, "الشروط والأحكام"),
  page("238445483", TERMS, "سياسة الاستخدام (llms.txt القديم)"),
  page("1793428156", [ROUTES.privacy], "سياسة الخصوصية"),
  page("855201523", RETURNS, "سياسة الاسترجاع"),
  // قرار المالك معلّق (صفحة للبرنامج أو 410): حتى يُحسم، قسم البرامج
  page("771232065", ["/#services"], "BE STRONG 45"),
  page("2135369806", [PLANS], "صفحة عروض ميتة"),
];

const CATEGORIES: readonly LegacyRedirect[] = [
  category("329370004", [PLANS], "باقات الاشتراك"),
  category("1402519495", [PLANS], "الباقات (ميت)"),
  category("129647316", PT, "التدريب الشخصي (ميت)"),
  category("937610863", [PLANS], "اللياقة البدنية (ميت)"),
  category("1402211433", REHAB, "التأهيل من الإصابات (ميت)"),
  category("30403944", SWIM, "السباحة وأكواجيم (ميت)"),
  category("237757897", [HOME], "استشارات أونلاين (ميت)"),
];

const PRODUCTS: readonly LegacyRedirect[] = [
  product("160158478", ["/memberships/three-months", PLANS], "اشتراك 3 أشهر"),
  product("988873207", ["/memberships/three-months", PLANS], "اشتراك 3 أشهر (قديم)"),
  product("762049923", ["/memberships/six-months", PLANS], "اشتراك 6 أشهر"),
  product("578113992", ["/memberships/one-year", PLANS], "اشتراك 12 شهرًا"),
  product("1366726800", [PLANS], "اشتراك 4 أشهر"),
  // عرض الأصدقاء مخفي حتى يؤكده المالك: صفحة الاشتراكات (يظهر فيها حين يُفعَّل)
  product("428248485", [PLANS], "عرض الأصدقاء"),
  product("1655018156", PT, "مدرب شخصي 8 حصص"),
  product("1665915946", PT, "تدريب شخصي 12 حصة"),
  product("606476565", PT, "تدريب شخصي 24 حصة"),
  product("1170941515", PT, "تدريب شخصي 30 حصة"),
  product("1721587061", PT, "باقة البداية (قديمة)"),
  product("755590273", PT, "باقة التطور (قديمة)"),
  product("1358527517", PT, "باقة الإنجاز (قديمة)"),
  product("1407127760", PT, "باقة التميز (قديمة)"),
  product("1820471823", REHAB, "تأهيل 6 جلسات"),
  product("105132362", REHAB, "تأهيل 12 جلسة"),
  product("503445577", REHAB, "تأهيل 18 جلسة"),
  product("1810761546", REHAB, "تأهيل 24 جلسة"),
  product("2105084024", REHAB, "تأهيل 6 جلسات (أُزيل)"),
  product("2051613224", SWIM, "سباحة 6 جلسات"),
  product("808554794", SWIM, "سباحة 12 جلسة"),
  product("1410744617", SWIM, "سباحة 18 جلسة"),
];

const ARTICLES: readonly LegacyRedirect[] = [
  { kind: "article", id: "43762865", to: BLOG, was: "تمارين الكارديو لحرق الدهون" },
  { kind: "article", id: "188901559", to: BLOG, was: "ما هو الكارديو" },
];

/** وسوم المتجر: لا يزال جوجل يعرض بعضها بأسعار قديمة (2026-12-28). */
const TAGS: readonly LegacyRedirect[] = [
  { kind: "tag", id: "1347267750", to: [ROUTES.facilities], was: "نادي رياضي بمسبح" },
];

export const LEGACY_REDIRECTS: readonly LegacyRedirect[] = [
  ...PAGES,
  ...CATEGORIES,
  ...PRODUCTS,
  ...ARTICLES,
  ...TAGS,
];

/** معرّف بنمطه لكنه ليس في الجدول: أقرب قسم لنوعه، لا 404 (روابط سلة متداولة في واتساب وإنستجرام). */
export const LEGACY_FALLBACKS: Readonly<Record<LegacyKind, LegacyTargets>> = {
  product: [PLANS],
  page: [HOME],
  category: [PLANS],
  article: BLOG,
  tag: [PLANS],
};

/** مسارات قديمة بلا معرّف، بنصها بعد إسقاط بادئة اللغة. */
export const LEGACY_PATHS: Readonly<Record<string, LegacyTargets>> = {
  "/offers": [PLANS],
  "/testimonials": ["/#reviews"],
  "/contact-us": ["/#contact"],
  "/agents.md": ["/llms.txt"],
  "/sitemap-1.xml": ["/sitemap.xml"],
  "/sitemap-2.xml": ["/sitemap.xml"],
  "/blog-1.xml": ["/sitemap.xml"],
};

/**
 * صيغة خريطة الموقع القديمة `/p/<اسم>` بلا معرّف: كلمة مميِّزة من الاسم ← الوجهة. الترتيب مهم: الأخص
 * أولًا («سياسة-الخصوصية» قبل «سياسة»).
 */
export const LEGACY_SLUG_PAGES: readonly (readonly [keyword: string, to: LegacyTargets])[] = [
  ["من-نحن", ["/#about"]],
  ["contact-us", ["/#contact"]],
  ["موقع-نادي", [ROUTES.location]],
  ["الأسئلة-الشائعة", ["/#faq"]],
  ["دليل-شراء", GUIDE],
  ["شروط", TERMS],
  ["سياسة-الخصوصية", [ROUTES.privacy]],
  ["سياسة-الاستبدال", RETURNS],
  ["سياسة-الاستخدام", TERMS],
];
