import type { ContentLocale } from "@masar/domain";

/**
 * أسماء حقول نموذج عرض الواجهة: يكتبها المكوّن ويقرؤها الخادم ويعيد إليها الأخطاء، وهي أسماء حقول
 * المجال نفسها (`validateShowcaseOffer`) فيظهر كل خطأ بجانب حقله. بلا اعتماد على الخادم.
 */
export const SHOWCASE_FIELDS = {
  id: "id",
  lockToken: "lockToken",
  imageId: "imageId",
  cta: "cta",
  productId: "productId",
  promotionId: "promotionId",
  showPrice: "showPrice",
  groupSize: "groupSize",
  startsAt: "startsAt",
  endsAt: "endsAt",
  sortOrder: "sortOrder",
  visible: "visible",
} as const;

export const SHOWCASE_TEXTS = ["title", "description", "badge", "whatsappMessage"] as const;
export type ShowcaseTextField = (typeof SHOWCASE_TEXTS)[number];

export function showcaseTextName(field: ShowcaseTextField, locale: ContentLocale): string {
  return `${field}.${locale}`;
}

export const CHECKED = "on";
