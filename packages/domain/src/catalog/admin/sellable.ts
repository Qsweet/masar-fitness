/** أنواع المنتجات وحالاتها كما في القاعدة (`product_kind` و`product_status`). */
export const PRODUCT_KINDS = [
  "membership",
  "digital_program",
  "assessed_service",
  "addon",
  "service",
] as const;
export type ProductKind = (typeof PRODUCT_KINDS)[number];

export const PRODUCT_STATUSES = ["draft", "active", "archived"] as const;
export type ProductStatus = (typeof PRODUCT_STATUSES)[number];

export interface SellableFacts {
  readonly status: ProductStatus;
  readonly kind: ProductKind;
  /** النسخة السارية الآن، أو null إن لم توجد. */
  readonly currentVersion:
    | (VersionDuration & {
        /** للخدمة: هل للنسخة باقة في `service_offers`؟ بلا باقة لا تُباع. */
        readonly hasServiceOffer?: boolean;
      })
    | null;
}

/** مدة النسخة: أشهر لباقة، أو أيام لتذكرة يوم أو أسبوع (القرار 174). واحدة منهما للاشتراك. */
export interface VersionDuration {
  readonly durationMonths: number | null;
  readonly durationDays: number | null;
}

export function hasDuration(version: VersionDuration): boolean {
  return version.durationMonths !== null || version.durationDays !== null;
}

/**
 * هل يُباع المنتج الآن؟ فعّال، وله نسخة سارية، ونوعه يُشترى مباشرة (الخدمة بتقييم تبدأ بحجز لا بدفع)،
 * والاشتراك له مدة، والخدمة لها باقة (القرار 173). القاعدة الواحدة التي تطبقها السلة (`loadCartLines`) وقائمة الموقع ولوحة التحكم.
 */
export function isSellable(facts: SellableFacts): boolean {
  if (facts.status !== "active" || facts.currentVersion === null) {
    return false;
  }
  if (facts.kind === "assessed_service") {
    return false;
  }
  if (facts.kind === "service") {
    return facts.currentVersion.hasServiceOffer === true;
  }
  return facts.kind !== "membership" || hasDuration(facts.currentVersion);
}
