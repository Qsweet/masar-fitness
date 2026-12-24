import type { OfferRedemptionMode, PartnerCategory } from "@masar/domain";

export interface StoreOfferCardItem {
  readonly id: string;
  readonly partnerName: string;
  readonly city: string;
  readonly category: PartnerCategory;
  readonly imageSrc: string;
  readonly title: string;
  readonly subtitle: string;
  readonly benefitLabel: string;
  readonly redemptionMode: OfferRedemptionMode;
  readonly eligibilityLabel: string;
  readonly sampleCode: string;
  readonly isFreeGift: boolean;
}

export const STORE_CATEGORY_LABELS: Readonly<
  Record<"all" | PartnerCategory, { readonly ar: string; readonly en: string }>
> = {
  all: { ar: "الكل", en: "All" },
  meals: { ar: "مطاعم صحية", en: "Healthy Meals" },
  nutrition: { ar: "مكملات وتغذية", en: "Supplements" },
  recovery: { ar: "استشفاء وعيادات", en: "Recovery" },
  coffee: { ar: "مقاهي مختصة", en: "Coffee" },
  labs: { ar: "مختبرات وفحوصات", en: "Labs" },
  apparel: { ar: "ملابس رياضية", en: "Apparel" },
};
