import { ADMIN_ROUTES, orderPath } from "./admin";

/** مسارات «الخدمات والحجوزات» (القرار 179). منفصلة ليبقى `admin.ts` ضمن حد طول الملف. */
const ROOT = `${ADMIN_ROUTES.home}/services`;

export const SERVICE_ROUTES = {
  overview: ROOT,
  packages: `${ROOT}/packages`,
  packagesNew: `${ROOT}/packages/new`,
  coaches: `${ROOT}/coaches`,
  coachesNew: `${ROOT}/coaches/new`,
  schedule: `${ROOT}/schedule`,
  slotsNew: `${ROOT}/schedule/new`,
  bookings: `${ROOT}/bookings`,
  settings: `${ROOT}/settings`,
} as const;

export const servicePackagePath = (id: string): string => `${SERVICE_ROUTES.packages}/${id}`;
export const servicePackageStatusPath = (id: string): string => `${servicePackagePath(id)}/status`;
export const serviceCoachPath = (id: string): string => `${SERVICE_ROUTES.coaches}/${id}`;
export const serviceSlotPath = (id: string): string => `${SERVICE_ROUTES.schedule}/${id}`;
export const serviceSlotCancelPath = (id: string): string => `${serviceSlotPath(id)}/cancel`;
/** إغلاق باقة عميل استُرد ماله، بمعرّف طلبه. */
export const serviceClosePath = (orderId: string): string => `${orderPath(orderId)}/service`;
/** جدول الأسبوع الذي فيه اليوم (‎YYYY-MM-DD‎). */
export const serviceWeekPath = (day: string): string => `${SERVICE_ROUTES.schedule}?day=${day}`;
export const serviceDayPath = (day: string): string => `${SERVICE_ROUTES.bookings}?day=${day}`;
