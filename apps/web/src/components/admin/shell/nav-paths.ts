import { ADMIN_ROUTES } from "@/config/admin";
import { SERVICE_ROUTES } from "@/config/admin-services";

/**
 * قراءة الرابط الحالي: أي قسم هو، وما مسار التنقل إليه. منفصلة عن جدول الأقسام (`nav-model.ts`) ليبقى
 * كل ملف ضمن حد الطول.
 */
const isUnderPath = (pathname: string, href: string) =>
  pathname === href || pathname.startsWith(`${href}/`);

/**
 * أقسام جذرها يشمل أقسامًا أخرى: تطابق نفسها ومساراتها المعلنة وحدها («النشر والسجل» في ‎/admin/content‎
 * لا تُعلَّم حالية في ‎/admin/content/texts‎).
 */
const OWNED_PATHS: Readonly<Record<string, readonly string[]>> = {
  [ADMIN_ROUTES.home]: [],
  [ADMIN_ROUTES.online]: [],
  [SERVICE_ROUTES.overview]: [],
  [ADMIN_ROUTES.content]: [
    ADMIN_ROUTES.contentPublish,
    ADMIN_ROUTES.contentHistory,
    ADMIN_ROUTES.contentDiscard,
  ],
};

/** القسم الحالي: الرئيسية بمطابقة تامة، وغيرها ببادئة المسار (صفحة موظف داخل «الموظفون»). */
export function isCurrentSection(pathname: string, href: string): boolean {
  const owned = Object.hasOwn(OWNED_PATHS, href) ? OWNED_PATHS[href] : undefined;
  if (owned !== undefined) {
    return pathname === href || owned.some((path) => isUnderPath(pathname, path));
  }
  return isUnderPath(pathname, href);
}

export interface Crumb {
  readonly href: string;
  readonly label: string;
}

const UUID_SEGMENT = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const ANY_ID = "*";

/**
 * مسار التنقل من الرابط: كل مقطع له اسم معروف يصير حلقة. المعرّف في الرابط يُطابَق بـ‎`*`‎ في خريطة
 * الأسماء («‎/admin/sales/orders/*‎» و«‎/admin/sales/orders/*‎/cancel»)، وما لا اسم له يأخذ الاسم
 * العام. الجذر «اللوحة» دائمًا أولًا.
 */
export function breadcrumbTrail(
  pathname: string,
  labels: Readonly<Record<string, string>>,
  detailLabel: string,
): Crumb[] {
  const segments = pathname.split("/").filter((segment) => segment !== "");
  const trail: Crumb[] = [];
  let href = "";
  let pattern = "";
  for (const segment of segments) {
    href = `${href}/${segment}`;
    pattern = `${pattern}/${UUID_SEGMENT.test(segment) ? ANY_ID : segment}`;
    const key = Object.hasOwn(labels, href) ? href : pattern;
    const known = Object.hasOwn(labels, key) ? labels[key] : undefined;
    trail.push({ href, label: known ?? detailLabel });
  }
  return trail;
}
