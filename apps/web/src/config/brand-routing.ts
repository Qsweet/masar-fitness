import { LOCALES } from "../i18n/locales";
import { isPublicSite, requestBrand, type BrandHosts, type RequestBrand } from "./brand-hosts";
import { isYallaLegalPath, ONLINE_PATH } from "./routes";

/**
 * أي مسار يُخدَّم على أي مضيف (القرار 144). مضيف يلا ستارت يخدّم يلا ستارت وحدها: كل ما عداها (اللوحة
 * وحساب النادي والمحفظة وبوابة الشريك والمتجر والشراء) يُحوَّل إلى النادي، فلا محتوى مكرر ولا كوكي
 * موظف أو محفظة على مضيفها. و‎/online‎ على مضيف النادي يُحوَّل إليها. والمضيف المجهول 404 حين يكون الموقع عامًا.
 */
export type HostDecision =
  | { readonly kind: "pass" }
  /** جذر مضيف يلا ستارت: صفحتها الأولى بلا تغيير الرابط */
  | { readonly kind: "yalla-home" }
  | { readonly kind: "redirect"; readonly location: string; readonly permanent: boolean }
  | { readonly kind: "not-found" };

export interface HostRequest {
  readonly host: string | null;
  readonly method: string;
  readonly pathname: string;
  readonly search: string;
  /** كوكي شراء يلا ستارت حاضرة على هذا المضيف */
  readonly hasPurchaseCookie: boolean;
  /** كوكي معاينة المحتوى حاضرة (صحتها تُفحص في الصفحة) */
  readonly hasPreviewCookie?: boolean;
}

const LOCALE_PREFIX = new RegExp(`^/(?:${LOCALES.join("|")})(?=/|$)`, "u");
/** ملفات لكل مضيف نسخته منها (المسارات تقرأ المضيف)، أو لا تخص علامة. */
const SHARED_FILES: ReadonlySet<string> = new Set([
  "/robots.txt",
  "/sitemap.xml",
  "/llms.txt",
  "/manifest.webmanifest",
]);
/** صور `public/` وأيقونات الجذر وحدها: لاحقة وحدها لا تُخرج صفحة من القاعدة. */
const STATIC_FILE = /^\/(?:(?:media|store)\/.+|[^/]+)\.(?:avif|gif|ico|jpe?g|png|svg|webp)$/u;
/** صور يلا ستارت: تُخدَّم على المضيفين (روابط مشاركة قديمة). */
const ONLINE_IMAGE = /^\/online\/[^/]+\.(?:jpe?g|png|webp)$/u;
/**
 * طلب بلا مضيف لا يأتي من زائر: محسّن الصور في Next يقرأ ملف `public/` بطلب داخلي بلا ترويسات. صورة عامة
 * بعينها تمر، وكل ما عداها يبقى مرفوضًا؛ وإلا سقطت كل صورة عبر ‎/_next/image‎ على الموقع العام (القرار 156).
 */
function isInternalImageRead(request: HostRequest): boolean {
  const { host, pathname } = request;
  return host === null && (STATIC_FILE.test(pathname) || ONLINE_IMAGE.test(pathname));
}

/** شاشتا يلا ستارت اللتان تقرآن كوكي الشراء. */
const PURCHASE_PATHS: ReadonlySet<string> = new Set([
  `${ONLINE_PATH}/payment`,
  `${ONLINE_PATH}/status`,
]);
const SAFE_METHODS: ReadonlySet<string> = new Set(["GET", "HEAD"]);

function withoutLocale(pathname: string): string {
  return pathname.replace(LOCALE_PREFIX, "") || "/";
}

export function isOnlinePath(pathname: string): boolean {
  const path = withoutLocale(pathname);
  return path === ONLINE_PATH || path.startsWith(`${ONLINE_PATH}/`);
}

function servedOnYalla(pathname: string): boolean {
  return isOnlinePath(pathname) || SHARED_FILES.has(pathname) || STATIC_FILE.test(pathname);
}

/** الوجهة نص يُلصق بالأصل المضبوط، لا `new URL(path, origin)`: مسار يبدأ بـ‎//‎ كان سيبدّل المضيف. */
function redirect(origin: string, request: HostRequest, permanent: boolean): HostDecision {
  if (!SAFE_METHODS.has(request.method)) return { kind: "not-found" };
  return { kind: "redirect", location: `${origin}${request.pathname}${request.search}`, permanent };
}

function onYalla(hosts: BrandHosts, request: HostRequest): HostDecision {
  if (withoutLocale(request.pathname) === "/") return { kind: "yalla-home" };
  return servedOnYalla(request.pathname)
    ? { kind: "pass" }
    : redirect(hosts.clubOrigin, request, true);
}

function onAlias(hosts: BrandHosts, request: HostRequest): HostDecision {
  const home = withoutLocale(request.pathname) === "/";
  if (!home && !servedOnYalla(request.pathname)) return redirect(hosts.clubOrigin, request, true);
  // بلا مضيف مستقل جذر الموقع للنادي، فصفحة يلا ستارت الأولى ‎/online‎
  const pathname = home ? (hosts.yallaHost === null ? ONLINE_PATH : "/") : request.pathname;
  return redirect(hosts.yallaOrigin, { ...request, pathname }, hosts.yallaHost !== null);
}

/**
 * ‎/online‎ على مضيف النادي: إلى مضيف يلا ستارت، تحويلًا مؤقتًا لأنه يتوقف على الكوكي. من بدأ شراءه هنا قبل
 * الفصل (كوكي الشراء على هذا المضيف) يكمل الدفع وصفحة حالته عليه، ثم ينتقل برابط لمرة واحدة. الإرسال (POST)
 * يمر: صفحة فُتحت قبل التحويل تكمل على مضيفها. وصفحتا يلا ستارت القانونيتان تُعرضان هنا لمن يحمل كوكي
 * المعاينة: جلسة الموظف على مضيف النادي وحده، فلا تُعاين المسودة على غيره (القرار 177).
 */
function onClub(hosts: BrandHosts, request: HostRequest): HostDecision {
  const finishesPurchase =
    request.hasPurchaseCookie && PURCHASE_PATHS.has(withoutLocale(request.pathname));
  const previewsLegal =
    request.hasPreviewCookie === true && isYallaLegalPath(withoutLocale(request.pathname));
  const moves =
    hosts.yallaHost !== null &&
    isOnlinePath(request.pathname) &&
    !ONLINE_IMAGE.test(request.pathname) &&
    !finishesPurchase &&
    !previewsLegal &&
    SAFE_METHODS.has(request.method);
  return moves ? redirect(hosts.yallaOrigin, request, false) : { kind: "pass" };
}

export function decideByHost(hosts: BrandHosts, request: HostRequest): HostDecision {
  const brand: RequestBrand = requestBrand(hosts, request.host);
  // بلا أصل صالح لا وجهة ولا مضيف معروف (الإقلاع يرفض هذا الإعداد)
  if (hosts.clubOrigin === "" || isInternalImageRead(request)) return { kind: "pass" };
  switch (brand) {
    case "yalla":
      return onYalla(hosts, request);
    case "yalla-alias":
      return onAlias(hosts, request);
    case "club-alias":
      return redirect(hosts.clubOrigin, request, true);
    case "club":
      return onClub(hosts, request);
    case "loopback":
      return { kind: "pass" };
    case "other":
      return { kind: isPublicSite(hosts) ? "not-found" : "pass" };
  }
}
