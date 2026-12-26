import { NextResponse, type NextRequest } from "next/server";
import { isHealthPage, isSensitiveUserPath } from "@/config/sensitive-paths";
import {
  ADMIN_OPEN_HEADER,
  ADMIN_OPEN_VALUE,
  isAdminConfigured,
  isAdminPath,
  NO_STORE_HEADER,
  PREVIEW_COOKIE_NAMES,
  PREVIEW_NO_STORE_HEADER,
} from "./config/admin";
import { ATTRIBUTION_PARAMS } from "@masar/domain";
import { brandHosts, ONLINE_PURCHASE_COOKIES } from "./config/brand-hosts";
import { decideByHost, isOnlinePath, type HostDecision } from "./config/brand-routing";
import { buildCsp, paymentFormActionOrigins } from "./config/csp";
import { matchLegacy, pickTarget } from "./config/legacy-match";
import { isSiteIndexable, NOINDEX_HEADER } from "./config/indexability";
import { isPublicPhoto } from "./config/public-photos";
import { ONLINE_PATH } from "./config/routes";
import { indexNowKeyPath } from "./config/seo-env";
import { EMPTY_CSP_EXTENSION, trackingCsp, type CspExtension } from "./config/tracking-csp";
import { DEFAULT_LOCALE } from "./i18n/locales";
import { captureAttribution } from "./server/tracking/attribution-cookie";
import { enabledProviders, siteTracking, TRACKING_HEADER } from "./server/tracking/site-config";

const CSP_HEADER = "Content-Security-Policy";

/**
 * لكل طلب صفحة: سياسة أمان المحتوى بـnonce جديد، وإغلاق الفهرسة ما لم يُفتح الإعداد صراحةً.
 * الإعداد يُقرأ عند الطلب، فنفس البناء يُنشر مغلقًا على النطاق المؤقت ومفتوحًا على الرسمي.
 * توجيه اللغات ليس هنا: هو قواعد ثابتة في next.config.ts (القرار 8). روابط الموقع القديم تُحوَّل هنا
 * قبل كل شيء (القرار 100).
 */
const HTTP_BAD_REQUEST = 400;
const HTTP_MOVED_PERMANENTLY = 301;
const HTTP_TEMPORARY_REDIRECT = 307;
const HTTP_PERMANENT_REDIRECT = 308;
const HTTP_NOT_FOUND = 404;

/**
 * رابط من الموقع القديم (متجر سلة) ← وجهته في الجديد بتحويل دائم في قفزة واحدة، مع إبقاء معاملات الحملة
 * (`utm_*` ومعرّفات النقر): الإعلانات القائمة تشير إلى روابط سلة. null لمسار ليس قديمًا. حالة الوجهات
 * (صفحة قانونية لم تُنشر، مدونة بلا مقال) تُقرأ عند المطابقة وحدها.
 */
async function legacyRedirect(request: NextRequest): Promise<NextResponse | null> {
  const targets = matchLegacy(request.nextUrl.pathname);
  if (targets === null) {
    return null;
  }
  const { legacyLiveness } = await import("./server/legacy-live");
  const [path = "/", hash] = pickTarget(targets, await legacyLiveness()).split("#");
  const url = new URL(path, request.url);
  for (const name of ATTRIBUTION_PARAMS) {
    const value = request.nextUrl.searchParams.get(name);
    if (value !== null) {
      url.searchParams.set(name, value);
    }
  }
  url.hash = hash ?? "";
  return NextResponse.redirect(url, HTTP_MOVED_PERMANENTLY);
}
/** رابط بترميز نسبة مئوية فاسد (مثل ‎%E0%A4%A‎) لا يُفك: يُرفض هنا بـ400 بدل أن يُسقط التوجيه بخطأ 500. */
function isMalformedPath(pathname: string): boolean {
  try {
    decodeURIComponent(pathname);
    return false;
  } catch {
    return true;
  }
}

/** المضيفان من البيئة مباشرة: الوسيط لا يحمّل إعداد الخادم، والإقلاع تحقق من القيمتين. */
function hostDecision(request: NextRequest): HostDecision {
  const hosts = brandHosts(process.env.SITE_URL, process.env.YALLA_START_DOMAIN);
  return decideByHost(hosts, {
    host: request.headers.get("host"),
    method: request.method,
    pathname: request.nextUrl.pathname,
    search: request.nextUrl.search,
    hasPurchaseCookie: Object.values(ONLINE_PURCHASE_COOKIES).some((name) =>
      request.cookies.has(name),
    ),
    hasPreviewCookie: PREVIEW_COOKIE_NAMES.some((name) => request.cookies.has(name)),
  });
}

/**
 * رد لا يبلغ الصفحة لأن المسار يخص العلامة الأخرى (القرار 144). التحويل المؤقت لا يُخزَّن، ولا 404: قاعدة
 * تخزين الصور في `next.config.ts` تُلصق ترويسة اليوم بأي رد على مسار الصورة، ولو كان رفضًا.
 */
function crossBrandResponse(decision: HostDecision): NextResponse | null {
  if (decision.kind === "not-found") {
    const { name, value } = PREVIEW_NO_STORE_HEADER;
    return new NextResponse(null, { status: HTTP_NOT_FOUND, headers: { [name]: value } });
  }
  if (decision.kind !== "redirect") {
    return null;
  }
  const status = decision.permanent ? HTTP_PERMANENT_REDIRECT : HTTP_TEMPORARY_REDIRECT;
  const response = NextResponse.redirect(decision.location, status);
  if (!decision.permanent) {
    response.headers.set(PREVIEW_NO_STORE_HEADER.name, PREVIEW_NO_STORE_HEADER.value);
  }
  return response;
}

/** صفحة التأهيل وباقاته تُباع من الموقع (القرار 181). الوسيط يقرأ البيئة مباشرة كسائر أعلامه. */
function isClosedHealthPage(pathname: string): boolean {
  return process.env.SERVICES_ENABLED === "true" && isHealthPage(pathname);
}

/** لا مسار ولا معاملات في مرجع الصفحة التالية لها: وسومها تقرأ `document.referrer`. */
function hideHealthReferrer(pathname: string, response: NextResponse): void {
  if (isClosedHealthPage(pathname)) {
    response.headers.set("Referrer-Policy", "strict-origin");
  }
}

/**
 * منصات القياس المفعّلة لصفحات الموقع العامة وحدها (اللوحة والمسارات الحساسة بلا وسوم): مضيفاتها
 * في CSP، وأسماؤها في ترويسة طلب داخلية تقرؤها الصفحة فلا ترسم وسمًا لم تفتحه السياسة (ADMIN_A5_TRACKING §6).
 */
async function trackingFor(pathname: string): Promise<{ csp: CspExtension; names: string }> {
  if (isAdminPath(pathname) || isSensitiveUserPath(pathname) || isClosedHealthPage(pathname)) {
    return { csp: EMPTY_CSP_EXTENSION, names: "" };
  }
  const providers = enabledProviders(await siteTracking());
  return { csp: trackingCsp(providers), names: providers.join(",") };
}

/**
 * ملف مفتاح IndexNow في جذر الموقع (‎/<المفتاح>.txt‎، نصه المفتاح وحده): يُخدَّم فقط والفهرسة مفتوحة
 * والمفتاح مضبوط بصيغته (القرار 106). غير ذلك يمر الطلب كأي مسار مجهول: 404 العامة، فالمعاينة لا تعلن
 * مفتاحًا ولا تكشف أن واحدًا مضبوط.
 */
function indexNowKeyFile(pathname: string): NextResponse | null {
  const key = process.env.INDEXNOW_KEY;
  const path = indexNowKeyPath(isSiteIndexable(process.env.SITE_INDEXABLE), key);
  if (path === null || pathname !== path) {
    return null;
  }
  return new NextResponse(key, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}

/**
 * صورة من `public/` بلا nonce ولا إسناد ولا `no-store`: كانت صور ‎/online/‎ تأخذ ترويسة بوابة العضو
 * (`private, no-store`) فتُنزَّل كاملة في كل صفحة. التخزين من next.config.ts.
 */
function photoFile(pathname: string): NextResponse | null {
  if (!isPublicPhoto(pathname)) {
    return null;
  }
  const response = NextResponse.next();
  if (!isSiteIndexable(process.env.SITE_INDEXABLE)) {
    response.headers.set(NOINDEX_HEADER.name, NOINDEX_HEADER.value);
  }
  return response;
}

/**
 * رد يسبق الصفحة: ملف مفتاح IndexNow (القرار 106)، ثم مسار يخص مضيف العلامة الأخرى (القرار 144)، ثم تحويل
 * رابط من الموقع القديم (القرار 100).
 */
async function earlyResponse(
  request: NextRequest,
  decision: HostDecision,
): Promise<NextResponse | null> {
  return (
    indexNowKeyFile(request.nextUrl.pathname) ??
    crossBrandResponse(decision) ??
    photoFile(request.nextUrl.pathname) ??
    (await legacyRedirect(request))
  );
}

function applySecurityHeaders(
  request: NextRequest,
  response: NextResponse,
  openAdmin: boolean,
  hasTracking: boolean,
): void {
  const previewing = PREVIEW_COOKIE_NAMES.some((name) => request.cookies.has(name));
  const sensitive = isSensitiveUserPath(request.nextUrl.pathname);
  if (previewing || sensitive) {
    response.headers.set(PREVIEW_NO_STORE_HEADER.name, PREVIEW_NO_STORE_HEADER.value);
  }
  if (openAdmin) {
    response.headers.set(NO_STORE_HEADER.name, NO_STORE_HEADER.value);
  }
  if (previewing || sensitive || openAdmin || !isSiteIndexable(process.env.SITE_INDEXABLE)) {
    response.headers.set(NOINDEX_HEADER.name, NOINDEX_HEADER.value);
  }
  if (!isAdminPath(request.nextUrl.pathname) && !sensitive) {
    captureAttribution(request, response, hasTracking);
  }
}

/** يمرر الطلب بترويساته؛ وجذر مضيف يلا ستارت يُخدَّم من صفحتها الأولى دون تغيير الرابط. */
function forward(request: NextRequest, headers: Headers, yallaHome: boolean): NextResponse {
  if (!yallaHome) {
    return NextResponse.next({ request: { headers } });
  }
  const url = request.nextUrl.clone();
  url.pathname = `/${DEFAULT_LOCALE}${ONLINE_PATH}`;
  return NextResponse.rewrite(url, { request: { headers } });
}

export async function proxy(request: NextRequest): Promise<NextResponse> {
  if (isMalformedPath(request.nextUrl.pathname)) {
    return new NextResponse(null, { status: HTTP_BAD_REQUEST });
  }
  const decision = hostDecision(request);
  const yallaHome = decision.kind === "yalla-home";
  const early = await earlyResponse(request, decision);
  if (early !== null) {
    return early;
  }
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const tracking = await trackingFor(request.nextUrl.pathname);
  const csp = buildCsp(
    nonce,
    process.env.NODE_ENV === "development",
    paymentFormActionOrigins(process.env),
    tracking.csp,
    yallaHome || isOnlinePath(request.nextUrl.pathname),
  );

  // Next يقرأ الـnonce من ترويسة السياسة في الطلب ويضعه على سكربتاته
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set(CSP_HEADER, csp);
  // ما يرسله العميل بهذا الاسم يُحذف دائمًا: الوسيط وحده يقرر أن اللوحة مفتوحة
  requestHeaders.delete(ADMIN_OPEN_HEADER);
  requestHeaders.set(TRACKING_HEADER, tracking.names);
  const openAdmin = isOpenAdminPath(request.nextUrl.pathname);
  if (openAdmin) {
    requestHeaders.set(ADMIN_OPEN_HEADER, ADMIN_OPEN_VALUE);
  }
  const response = forward(request, requestHeaders, yallaHome);
  response.headers.set(CSP_HEADER, csp);
  hideHealthReferrer(request.nextUrl.pathname, response);
  applySecurityHeaders(request, response, openAdmin, tracking.names !== "");
  return response;
}

/**
 * مسار لوحة مضبوطة بصيغته الحرفية (‎/admin‎ بحروف صغيرة وبلا ترميز): يُعلَّم الطلب بترويسة داخلية،
 * ولا يُخزَّن رده ولا يُفهرس أبدًا. كل ما عداه (لوحة بلا `ADMIN_SECRET_KEY`، أو ‎/Admin‎ أو ‎/%61dmin‎)
 * لا يُعلَّم، فقاعدة next.config تخدّمه من اللغة الافتراضية كأي مسار مجهول: صفحة «غير موجودة» العامة
 * بحالة 404، بالجسم والترويسات نفسها، فلا يُعرف من الرد أن اللوحة موجودة. الوسيط لا يعيد الكتابة
 * بنفسه: إعادة كتابته تضيف ترويسة ‎x-middleware-rewrite‎ إلى الرد فتميّزه.
 */
function isOpenAdminPath(pathname: string): boolean {
  return isAdminPath(pathname) && isAdminConfigured(process.env.ADMIN_SECRET_KEY);
}

export const config = {
  /*
   * كل المسارات عدا الواجهات وملفات Next الداخلية. لا استثناء بالامتداد:
   * الاستثناء بلاحقة المسار كان يُخرج أي صفحة HTML ينتهي رابطها بامتداد بلا سياسة أمان ولا منع فهرسة.
   */
  matcher: ["/((?!api/|_next/static/|_next/image).*)"],
};
