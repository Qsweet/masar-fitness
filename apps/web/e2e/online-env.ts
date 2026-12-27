/**
 * خادم يلا ستارت المفتوحة: رابطها في الترويسة وتبويبها البارز يغيّران قياس الترويسة وأول شاشة، وهي مغلقة
 * على بقية خوادم الاختبار. والسلة ظاهرة معها كالموقع المنشور. بلا دفع: الروابط العامة وحدها ما يُختبر هنا.
 */
export const ONLINE_ENV = {
  ONLINE_ENABLED: "yes",
  ONLINE_CLUB_LINKS: "yes",
  CHECKOUT_ENABLED: "true",
} as const;

/** إزاحة منفذ كل خادم عن `PLAYWRIGHT_PORT` لاختبار يقرأ الموقع نفسه من أكثر من خادم. */
export const PAYMENTS_PORT_OFFSET = 2;
export const ADMIN_PORT_OFFSET = 3;
export const INDEXABLE_PORT_OFFSET = 5;
export const ONLINE_PORT_OFFSET = 6;
