import "server-only";
import { findServicePackage } from "@masar/db";
import { DomainError, type ServiceOfferTerms } from "@masar/domain";
import { getDb } from "../db";
import { isServicesEnabled } from "./flag";
import { getServiceSaleGaps } from "./sale-gate";

/** تعذّر البيع الآن لنقص في الباقة أو المواعيد أو الترخيص. النواقص نفسها للوحة لا للعميل. */
export const SERVICE_NOT_READY = "service.not_ready";

/** السعر المعروض سعر الأعضاء، والجوال المكتوب غير جوال الحساب: السعر لصاحب الجلسة وحده. */
export const MEMBER_PHONE = "service.member_phone";

/**
 * بوابة الخدمة في مسار الشراء الواحد (القراران 173 و181). `none`: ليس خدمة، أو العلم مغلق، فيمضي المسار
 * كما كان ومنتج الخدمة فيه غير متاح. `refused`: خدمة ينقصها ما يُباع به. `open`: تُسعَّر وتُطلب بإذنها.
 */
export type ServiceGate =
  | { readonly kind: "none" }
  | { readonly kind: "refused"; readonly error: DomainError }
  | { readonly kind: "open"; readonly terms: ServiceOfferTerms };

const NONE: ServiceGate = { kind: "none" };

export async function serviceGate(slug: string): Promise<ServiceGate> {
  const terms = await getServiceTerms(slug);
  if (terms === null) {
    return NONE;
  }
  const gaps = await getServiceSaleGaps(slug);
  if (gaps === null) {
    return NONE;
  }
  return gaps.length === 0
    ? { kind: "open", terms }
    : { kind: "refused", error: new DomainError("conflict", SERVICE_NOT_READY) };
}

/** شروط باقة الخدمة، أو null لغير الخدمة أو والعلم مغلق (بلا قراءة). */
export async function getServiceTerms(slug: string): Promise<ServiceOfferTerms | null> {
  return isServicesEnabled() ? findServicePackage(getDb(), slug, new Date()) : null;
}
