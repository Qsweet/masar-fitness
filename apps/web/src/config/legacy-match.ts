import {
  LEGACY_FALLBACKS,
  LEGACY_PATHS,
  LEGACY_REDIRECTS,
  LEGACY_SLUG_PAGES,
  type LegacyKind,
  type LegacyTargets,
} from "./legacy-redirects";

/**
 * مطابقة رابط قديم (docs/research/OLD_SITE_GAP.md §ج.1): بعد فك الترميز وإسقاط بادئة اللغة والشرطة
 * الأخيرة، يُقرأ المعرّف الرقمي من آخر المسار بنمط نوعه. نقية بلا قاعدة ولا منصة: يقرؤها الوسيط لكل
 * طلب، وأغلب الطلبات تخرج من أول فحص (لا رقم في آخر المسار ولا مسار قديم معروف).
 */
/** معرّفات سلة من 6 أرقام فأكثر: مقطع قصير مثل ‎/p2‎ ليس رابطًا قديمًا. */
const ID = "(\\d{6,12})";
/**
 * اسم سلة قبل المعرّف: مقطع واحد فيه شرطة أو حرف غير لاتيني (`اشتراك-نادي-سنة-بريدة`، `contact-us`).
 * مقطع لاتيني بلا شرطة (`admin`، `api`، `memberships`) ليس اسم سلة، فلا يُحوَّل ‎/admin/c1234567‎.
 */
const SLUG = "/(?=[^/]*(?:-|[^\\x00-\\x7F]))[^/]+";
const PATTERNS: readonly (readonly [LegacyKind, RegExp])[] = [
  ["article", new RegExp(`^/blog${SLUG}/a-${ID}$`)],
  ["product", new RegExp(`^${SLUG}/p${ID}$`)],
  ["page", new RegExp(`^${SLUG}/page-${ID}$`)],
  ["category", new RegExp(`^${SLUG}/c${ID}$`)],
  ["tag", new RegExp(`^${SLUG}/tag-${ID}$`)],
];
/** تصنيفات المدونة ووسومها وصفحة كاتبها: صفحات رقيقة، كلها إلى المدونة. */
const BLOG_TAXONOMY = /^\/blog\/(?:[^/]+\/(?:c-|tag-)\d+|author\/\d+)$/;
/** صيغة خريطة الموقع القديمة: ‎/p/<اسم سلة>‎ بالشكل نفسه (شرطة أو حرف غير لاتيني). */
const SLUG_PAGE = new RegExp(`^/p(${SLUG})$`);
/**
 * بادئة اللغة تُسقط قبل المطابقة: ‎/en‎ (القديم يحوّلها إلى الرئيسية)، و‎/ar‎ التي يتركها `next.config.ts`
 * للوسيط حين يكون ما بعدها رابطًا قديمًا، فيصل في قفزة واحدة.
 */
const LOCALE_PREFIX = /^\/(?:en|ar)(?=\/)/;
/** المعرّف 238445483 مشترك في llms.txt القديم بين «سياسة الاستخدام» و«سياسة الخصوصية»: الاسم يحسم. */
const SHARED_POLICY_ID = "238445483";
const PRIVACY_WORD = "الخصوصية";

function normalize(pathname: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  const path = decoded.replace(LOCALE_PREFIX, "");
  return path.length > 1 && path.endsWith("/") ? path.slice(0, -1) : path;
}

function byId(kind: LegacyKind, id: string, path: string): LegacyTargets {
  if (id === SHARED_POLICY_ID && path.includes(PRIVACY_WORD)) {
    return ["/privacy"];
  }
  const row = LEGACY_REDIRECTS.find((entry) => entry.kind === kind && entry.id === id);
  return row?.to ?? LEGACY_FALLBACKS[kind];
}

function bySlug(path: string): LegacyTargets | null {
  const slug = SLUG_PAGE.exec(path)?.[1]?.slice(1);
  if (slug === undefined) {
    return null;
  }
  // صيغة خريطة الموقع القديمة تكتب المسافة «+» والشرطة المزدوجة: تُوحَّد إلى شرطة واحدة
  const name = slug.replace(/[+\s-]+/g, "-");
  return LEGACY_SLUG_PAGES.find(([keyword]) => name.includes(keyword))?.[1] ?? ["/"];
}

/**
 * وجهات رابط قديم بترتيب الأفضلية، أو null لمسار ليس من الموقع القديم (يُخدَّم كأي طلب).
 */
export function matchLegacy(pathname: string): LegacyTargets | null {
  const path = normalize(pathname);
  if (path === null) {
    return null;
  }
  if (Object.hasOwn(LEGACY_PATHS, path)) {
    return LEGACY_PATHS[path] ?? null;
  }
  if (BLOG_TAXONOMY.test(path)) {
    return LEGACY_FALLBACKS.article;
  }
  for (const [kind, pattern] of PATTERNS) {
    const id = pattern.exec(path)?.[1];
    if (id !== undefined) {
      return byId(kind, id, path);
    }
  }
  return bySlug(path);
}

/** أول وجهة حية بحسب `isLive`؛ الأخيرة حية دائمًا فهي الملجأ. */
export function pickTarget(targets: LegacyTargets, isLive: (path: string) => boolean): string {
  return targets.find((target) => isLive(target)) ?? targets[targets.length - 1] ?? "/";
}
