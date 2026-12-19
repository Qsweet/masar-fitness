import { NextResponse, type NextRequest } from "next/server";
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
import { buildCsp, paymentFormActionOrigins } from "./config/csp";
import { matchLegacy, pickTarget } from "./config/legacy-match";
import { isSiteIndexable, NOINDEX_HEADER } from "./config/indexability";
import { indexNowKeyPath } from "./config/seo-env";
import { EMPTY_CSP_EXTENSION, trackingCsp, type CspExtension } from "./config/tracking-csp";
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

const LOCALE_PREFIX = /^\/(?:ar|en)(?=\/|$)/;

const OFFICIAL_YALLA_DOMAINS = new Set([
  "start.mastersway.co",
  "www.start.mastersway.co",
  "yallastart.co",
  "www.yallastart.co",
]);

function isYallaStartDomain(request: NextRequest): boolean {
  const host = (request.headers.get("host") ?? "").split(":")[0]?.toLowerCase() ?? "";
  if (OFFICIAL_YALLA_DOMAINS.has(host)) {
    return true;
  }
  const configured = process.env.YALLA_START_DOMAIN?.trim().toLowerCase();
  if (!configured) return false;
  return host === configured || host === `www.${configured}`;
}

function isFormScanPath(pathname: string, standaloneYalla = false): boolean {
  if (standaloneYalla) return true;
  const path = pathname.replace(LOCALE_PREFIX, "") || "/";
  return path === "/online" || path.startsWith("/online/");
}

/**
 * المسارات الحساسة للعميل (روابط الطلبات بالتوكن السري، صفحات الدفع والتفعيل، وحسابات الأعضاء/يلا ستارت):
 * يُحجب عنها تحميل سكربتات التتبع الخارجية وتُفرض عليها `Cache-Control: private, no-store` و `noindex`
 * لمنع تسرب التوكنات أو البيانات الصحية ولتعزيز امتثال PCI DSS v4.0.1 SAQ A.
 */
function isSensitiveUserPath(pathname: string): boolean {
  const path = pathname.replace(LOCALE_PREFIX, "") || "/";
  if (
    path === "/account" ||
    path.startsWith("/account/") ||
    path.startsWith("/checkout/orders/") ||
    path.startsWith("/checkout/demo-pay/")
  ) {
    return true;
  }
  if (path.startsWith("/online/")) {
    return !path.startsWith("/online/program/");
  }
  return false;
}

/**
 * منصات القياس المفعّلة لصفحات الموقع العامة وحدها (اللوحة والمسارات الحساسة بلا وسوم): مضيفاتها
 * في CSP، وأسماؤها في ترويسة طلب داخلية تقرؤها الصفحة فلا ترسم وسمًا لم تفتحه السياسة (ADMIN_A5_TRACKING §6).
 */
async function trackingFor(pathname: string): Promise<{ csp: CspExtension; names: string }> {
  if (isAdminPath(pathname) || isSensitiveUserPath(pathname)) {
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

/** رد يسبق الصفحة: ملف مفتاح IndexNow (القرار 106)، ثم تحويل رابط من الموقع القديم (القرار 100). */
async function earlyResponse(request: NextRequest): Promise<NextResponse | null> {
  return indexNowKeyFile(request.nextUrl.pathname) ?? (await legacyRedirect(request));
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

export async function proxy(request: NextRequest): Promise<NextResponse> {
  if (isMalformedPath(request.nextUrl.pathname)) {
    return new NextResponse(null, { status: HTTP_BAD_REQUEST });
  }
  const standaloneYalla = isYallaStartDomain(request);
  const early = await earlyResponse(request);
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
    isFormScanPath(request.nextUrl.pathname, standaloneYalla),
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
  const response =
    standaloneYalla && request.nextUrl.pathname === "/"
      ? (() => {
          const rewriteUrl = request.nextUrl.clone();
          rewriteUrl.pathname = "/ar/online";
          return NextResponse.rewrite(rewriteUrl, { request: { headers: requestHeaders } });
        })()
      : NextResponse.next({ request: { headers: requestHeaders } });

  response.headers.set(CSP_HEADER, csp);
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
