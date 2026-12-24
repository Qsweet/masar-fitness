import { adminAr as TEXT } from "../src/i18n/admin/ar";

/** مجموعة المبيعات في الشريط لكل من يقرؤها (إعدادات البيع للمالك وحده). */
export const SALES_NAV = [
  TEXT.nav.orders,
  TEXT.nav.abandoned,
  TEXT.nav.customers,
  TEXT.nav.plans,
  TEXT.nav.promotions,
  TEXT.nav.showcase,
  TEXT.nav.partners,
];
/** مجموعة يلا ستارت بعد المبيعات كما يراها دور المبيعات: بلا محرر الصفحة (كتابة المحتوى). */
export const ONLINE_NAV = [
  TEXT.nav.online,
  TEXT.nav.onlinePrograms,
  TEXT.nav.onlineCases,
  TEXT.nav.onlineScans,
  TEXT.nav.onlineEnrollments,
];
/** المجموعة كاملة للمالك والمدير؛ والمحرر يرى منها محرر الصفحة وحده. */
export const ONLINE_NAV_FULL = [...ONLINE_NAV, TEXT.nav.onlineContent];
