import { isYallaLegalPath } from "./routes";

const LOCALE_PREFIX = /^\/(?:ar|en)(?=\/|$)/;

/**
 * المسارات الحساسة للعميل (روابط الطلبات بالتوكن السري، صفحات الدفع والتفعيل، وحسابات الأعضاء/يلا ستارت):
 * يُحجب عنها تحميل سكربتات التتبع الخارجية وتُفرض عليها `Cache-Control: private, no-store` و `noindex`
 * لمنع تسرب التوكنات أو البيانات الصحية ولتعزيز امتثال PCI DSS v4.0.1 SAQ A.
 */
export function isSensitiveUserPath(pathname: string): boolean {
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
    return !path.startsWith("/online/program/") && !isYallaLegalPath(path);
  }
  return false;
}
