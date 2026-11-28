/** صف `showcase_offers` ↔ محتوى المجال (القرار 116). مصدر واحد لأسماء الأعمدة في القراءة والكتابة. */
import type { ShowcaseOfferContent } from "@masar/domain";
import type { Prisma } from "../generated/prisma/client";

export type ShowcaseColumns = Omit<
  Prisma.ShowcaseOfferUncheckedCreateInput,
  "id" | "clubId" | "createdAt" | "updatedAt"
>;

export function showcaseColumns(content: ShowcaseOfferContent): ShowcaseColumns {
  return {
    titleAr: content.title.ar,
    titleEn: content.title.en,
    descriptionAr: content.description.ar,
    descriptionEn: content.description.en,
    badgeAr: content.badge.ar,
    badgeEn: content.badge.en,
    imageAssetId: content.imageId,
    cta: content.cta,
    whatsappMessageAr: content.whatsappMessage.ar,
    whatsappMessageEn: content.whatsappMessage.en,
    productId: content.productId,
    promotionId: content.promotionId,
    showPrice: content.showPrice,
    groupSize: content.groupSize,
    startsAt: content.startsAt,
    endsAt: content.endsAt,
    sortOrder: content.sortOrder,
    visible: content.visible,
  };
}

interface ContentRow {
  readonly titleAr: string;
  readonly titleEn: string;
  readonly descriptionAr: string;
  readonly descriptionEn: string;
  readonly badgeAr: string;
  readonly badgeEn: string;
  readonly imageAssetId: string | null;
  readonly cta: ShowcaseOfferContent["cta"];
  readonly whatsappMessageAr: string;
  readonly whatsappMessageEn: string;
  readonly productId: string | null;
  readonly promotionId: string | null;
  readonly showPrice: boolean;
  readonly groupSize: number | null;
  readonly startsAt: Date | null;
  readonly endsAt: Date | null;
  readonly sortOrder: number;
  readonly visible: boolean;
}

export function showcaseContent(row: ContentRow): ShowcaseOfferContent {
  return {
    title: { ar: row.titleAr, en: row.titleEn },
    description: { ar: row.descriptionAr, en: row.descriptionEn },
    badge: { ar: row.badgeAr, en: row.badgeEn },
    imageId: row.imageAssetId,
    cta: row.cta,
    whatsappMessage: { ar: row.whatsappMessageAr, en: row.whatsappMessageEn },
    productId: row.productId,
    promotionId: row.promotionId,
    showPrice: row.showPrice,
    groupSize: row.groupSize,
    startsAt: row.startsAt,
    endsAt: row.endsAt,
    sortOrder: row.sortOrder,
    visible: row.visible,
  };
}

/** رمز القفل المتفائل لنموذج التعديل. */
export function showcaseLockToken(updatedAt: Date): string {
  return String(updatedAt.getTime());
}
