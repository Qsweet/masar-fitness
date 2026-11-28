/** ما يجوز ربطه بعرض الواجهة من نادي الموظف وحده (القرار 116): للتحقق ولقوائم النموذج. */
import {
  type LocalizedText,
  type PromotionScope,
  type PromotionStatus,
  type ShowcaseReferences,
} from "@masar/domain";
import type { Db } from "../client";
import { findAsset } from "../content/media";

export interface ShowcaseProductOption {
  readonly id: string;
  readonly name: LocalizedText;
}

export interface ShowcasePromotionOption {
  readonly id: string;
  readonly name: LocalizedText;
  readonly automatic: boolean;
  readonly status: PromotionStatus;
  readonly scope: PromotionScope;
}

export interface ShowcaseOptions {
  /** باقات النادي غير المؤرشفة. */
  readonly products: readonly ShowcaseProductOption[];
  /** عروض التسعير كلها؛ النموذج يعرض غير المؤرشفة. */
  readonly promotions: readonly ShowcasePromotionOption[];
}

export async function loadShowcaseOptions(db: Db, clubId: string): Promise<ShowcaseOptions> {
  const [products, promotions] = await Promise.all([
    db.product.findMany({
      where: { clubId, kind: "membership", status: { not: "archived" } },
      select: { id: true, nameAr: true, nameEn: true },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    }),
    db.promotion.findMany({
      where: { clubId },
      include: { products: { select: { productId: true } } },
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    }),
  ]);
  return {
    products: products.map((row) => ({ id: row.id, name: { ar: row.nameAr, en: row.nameEn } })),
    promotions: promotions.map((row) => ({
      id: row.id,
      name: { ar: row.nameAr, en: row.nameEn },
      automatic: row.code === null,
      status: row.status,
      scope:
        row.scope === "all_products"
          ? { kind: "all_products" }
          : { kind: "listed_products", productIds: row.products.map((link) => link.productId) },
    })),
  };
}

/** مراجع التحقق: الخيارات نفسها، والصورة بمعرّفها من مكتبة النادي. */
export async function showcaseReferences(
  db: Db,
  clubId: string,
  input: { readonly imageId: string; readonly timeZone: string },
): Promise<ShowcaseReferences> {
  const options = await loadShowcaseOptions(db, clubId);
  const image = input.imageId === "" ? null : await findAsset(db, clubId, input.imageId);
  return {
    products: new Set(options.products.map((product) => product.id)),
    promotions: new Map(
      options.promotions.map((promotion) => [
        promotion.id,
        {
          automatic: promotion.automatic,
          archived: promotion.status === "archived",
          scope: promotion.scope,
        },
      ]),
    ),
    images: new Set(image === null ? [] : [image.id]),
    timeZone: input.timeZone,
  };
}
