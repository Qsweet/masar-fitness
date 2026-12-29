import { COMPLAINT_ROUTES, isYallaLegalPath, PROGRAM_ROUTES, ROUTES } from "./routes";

const LOCALE_PREFIX = /^\/(?:ar|en)(?=\/|$)/;

/** شراء باقات التأهيل: عنوانها يحمل اسم الباقة، وكل باقاته تبدأ بهذا (`packageSlug` في اللوحة). */
const REHAB_CHECKOUT = "/checkout/rehab-";

/**
 * صفحة التأهيل وشراء باقاته (القراران 181 و182)، والخدمات مفتوحة أو مغلقة: بلا وسوم إعلان ولا عنوانها في مرجع الصفحة
 * التالية، لأن زيارتها وحدها تدل على حالة صحية. صفحة البرنامج تبقى مفهرسة وتُخزَّن كأي صفحة عامة.
 */
export function isHealthPage(pathname: string): boolean {
  const path = pathname.replace(LOCALE_PREFIX, "").replace(/\/$/, "");
  return path === PROGRAM_ROUTES.rehab || path.startsWith(REHAB_CHECKOUT);
}

function isComplaintsPath(path: string): boolean {
  return path === COMPLAINT_ROUTES.form || path.startsWith(`${COMPLAINT_ROUTES.form}/`);
}

/**
 * المسارات الحساسة للعميل (روابط الطلبات بالتوكن السري، صفحات الدفع والتفعيل، وحسابات الأعضاء/يلا ستارت،
 * والشكاوى التي يكتب العميل نصها في الصفحة، القرار 185):
 * يُحجب عنها تحميل سكربتات التتبع الخارجية وتُفرض عليها `Cache-Control: private, no-store` و `noindex`
 * لمنع تسرب التوكنات أو البيانات الصحية ولتعزيز امتثال PCI DSS v4.0.1 SAQ A.
 */
export function isSensitiveUserPath(pathname: string): boolean {
  const path = pathname.replace(LOCALE_PREFIX, "") || "/";
  if (
    path === "/account" ||
    path.startsWith("/account/") ||
    isComplaintsPath(path) ||
    path.startsWith(REHAB_CHECKOUT) ||
    path.startsWith("/checkout/orders/") ||
    path.startsWith("/checkout/demo-pay/")
  ) {
    return true;
  }
  if (path.startsWith("/online/")) {
    return !path.startsWith("/online/program/") && !isYallaLegalPath(path);
  }
  return false;
}

/**
 * صفحات تُقاس ولا يُسجَّل تصفحها (القرار 215): صفحة التجربة تعرض اسم الزائر وجواله وتضعهما في رابط واتساب،
 * وإخفاء Clarity للنصوص لا يشمل الروابط؛ وفحص اللياقة إجابات عن الجسم تدل عليها النقرات؛ وبوابة الشركاء للشركاء.
 */
const UNRECORDED_PATHS = [ROUTES.trial, ROUTES.fitnessAssessment, "/partner"] as const;

export function isUnrecordedPath(pathname: string): boolean {
  const path = pathname.replace(LOCALE_PREFIX, "");
  return UNRECORDED_PATHS.some((root) => path === root || path.startsWith(`${root}/`));
}
