/**
 * بوابة بيع الخدمة (القرار 178): لا تُباع خدمة قبل اكتمال بياناتها وشروطها ومتطلبات تشغيلها. القائمة كلها
 * تُرجَع لتعرضها اللوحة، لا أول نقص فقط.
 */
import type { ServiceCategory, ServicePackage } from "./offer";

export const SERVICE_SALE_GAPS = [
  "price",
  "package",
  "session_length",
  "validity",
  "terms",
  "active_coach",
  "bookable_capacity",
  "rehab_licence",
] as const;
export type ServiceSaleGap = (typeof SERVICE_SALE_GAPS)[number];

export interface ServiceSaleFacts {
  /** سعر النسخة السارية بالهللة، أو null بلا نسخة سارية. */
  readonly priceMinor: number | null;
  /** الباقة المعلّقة على النسخة السارية، أو null. */
  readonly offer: {
    readonly category: ServiceCategory;
    readonly package: ServicePackage;
    readonly sessionMinutes: number;
    readonly validityDays: number;
  } | null;
  /** الشروط وسياسة الاسترجاع منشورتان، فالموافقة عليهما تُفرض وتُختم على الطلب. */
  readonly termsPublished: boolean;
  readonly activeCoaches: number;
  /** مقاعد شاغرة في مواعيد قادمة مفتوحة لمدربين مفعّلين، داخل ساعات الفئة والمرفق وقبل نهاية صلاحية شراء اليوم. */
  readonly bookableSeats: number;
  /** تأكيد المالك لترخيص التأهيل الرياضي مسجَّل باسمه وتاريخه. */
  readonly rehabLicenceConfirmed: boolean;
}

function offerGaps(offer: ServiceSaleFacts["offer"]): ServiceSaleGap[] {
  if (offer === null) {
    return ["package", "session_length", "validity"];
  }
  const size =
    offer.package.kind === "sessions" ? offer.package.sessions : offer.package.daysPerWeek;
  return [
    ...(size > 0 ? [] : (["package"] as const)),
    ...(offer.sessionMinutes > 0 ? [] : (["session_length"] as const)),
    ...(offer.validityDays > 0 ? [] : (["validity"] as const)),
  ];
}

/** ما ينقص الخدمة لتُباع، بترتيب `SERVICE_SALE_GAPS`. فارغة = جاهزة. */
export function serviceSaleGaps(facts: ServiceSaleFacts): readonly ServiceSaleGap[] {
  const gaps = new Set<ServiceSaleGap>(offerGaps(facts.offer));
  if (facts.priceMinor === null || facts.priceMinor <= 0) {
    gaps.add("price");
  }
  if (!facts.termsPublished) {
    gaps.add("terms");
  }
  if (facts.activeCoaches < 1) {
    gaps.add("active_coach");
  }
  if (facts.bookableSeats < 1) {
    gaps.add("bookable_capacity");
  }
  if (facts.offer?.category === "rehab" && !facts.rehabLicenceConfirmed) {
    gaps.add("rehab_licence");
  }
  return SERVICE_SALE_GAPS.filter((gap) => gaps.has(gap));
}
