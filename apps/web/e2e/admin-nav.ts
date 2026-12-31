import { adminAr as TEXT } from "../src/i18n/admin/ar";

/** مجموعة المبيعات في الشريط لكل من يقرؤها (إعدادات البيع للمالك وحده). */
export const SALES_NAV = [
  TEXT.nav.orders,
  TEXT.nav.abandoned,
  TEXT.nav.installments,
  TEXT.nav.customers,
  TEXT.nav.leads,
  TEXT.nav.plans,
  TEXT.nav.promotions,
  TEXT.nav.showcase,
  TEXT.nav.partners,
];
/**
 * مجموعة يلا ستارت كما يراها دور المبيعات: بلا الاستفسارات والقراءات (بيانات صحية، `health.read`،
 * القرار 159) وبلا محرر الصفحة (لمن ينشر المحتوى).
 */
export const ONLINE_NAV = [TEXT.nav.online, TEXT.nav.onlinePrograms, TEXT.nav.onlineEnrollments];
/** المجموعة كاملة للمالك والمدير. */
export const ONLINE_NAV_FULL = [
  TEXT.nav.online,
  TEXT.nav.onlinePrograms,
  TEXT.nav.onlineCases,
  TEXT.nav.onlineScans,
  TEXT.nav.onlineEnrollments,
  TEXT.nav.onlineContent,
];
