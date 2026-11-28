/** قراءة عروض الواجهة (القرار 116): للوحة كلها، وللموقع ما يقع في نافذته الآن وحده. */
import {
  showcaseWindow,
  type LocalizedText,
  type PromotionStatus,
  type ShowcaseOfferContent,
  type ShowcaseWindow,
} from "@masar/domain";
import type { Db } from "../client";
import type { Tx } from "../commerce/transaction";
import { assetOf, type MediaAsset } from "../content/media";
import type { Prisma } from "../generated/prisma/client";
import { showcaseContent, showcaseLockToken } from "./columns";

const INCLUDE = {
  product: { select: { id: true, slug: true, nameAr: true, nameEn: true } },
  promotion: {
    select: { id: true, nameAr: true, nameEn: true, status: true, startsAt: true, endsAt: true },
  },
  image: true,
} satisfies Prisma.ShowcaseOfferInclude;

const ORDER = [{ sortOrder: "asc" }, { createdAt: "asc" }, { id: "asc" }] as const;

type Row = Prisma.ShowcaseOfferGetPayload<{ include: typeof INCLUDE }>;

export interface ShowcaseOfferRecord {
  readonly id: string;
  readonly content: ShowcaseOfferContent;
  /** النافذة الفعلية: نافذة عرض التسعير المربوط، أو نافذة العرض نفسه. */
  readonly window: ShowcaseWindow | null;
  readonly product: {
    readonly id: string;
    readonly slug: string;
    readonly name: LocalizedText;
  } | null;
  readonly promotion: {
    readonly id: string;
    readonly name: LocalizedText;
    readonly status: PromotionStatus;
  } | null;
  readonly image: MediaAsset | null;
  readonly lockToken: string;
  readonly createdAt: Date;
}

function toRecord(row: Row): ShowcaseOfferRecord {
  const content = showcaseContent(row);
  const { product, promotion } = row;
  return {
    id: row.id,
    content,
    window: showcaseWindow(content, promotion),
    product:
      product === null
        ? null
        : { id: product.id, slug: product.slug, name: { ar: product.nameAr, en: product.nameEn } },
    promotion:
      promotion === null
        ? null
        : {
            id: promotion.id,
            name: { ar: promotion.nameAr, en: promotion.nameEn },
            status: promotion.status,
          },
    image: row.image === null ? null : assetOf(row.image),
    lockToken: showcaseLockToken(row.updatedAt),
    createdAt: row.createdAt,
  };
}

/** كل عروض الواجهة للنادي بترتيب العرض. */
export async function listShowcaseOffers(db: Db, clubId: string): Promise<ShowcaseOfferRecord[]> {
  const rows = await db.showcaseOffer.findMany({
    where: { clubId },
    include: INCLUDE,
    orderBy: [...ORDER],
  });
  return rows.map(toRecord);
}

export async function findShowcaseOffer(
  db: Db | Tx,
  clubId: string,
  id: string,
): Promise<ShowcaseOfferRecord | null> {
  const row = await db.showcaseOffer.findFirst({ where: { id, clubId }, include: INCLUDE });
  return row === null ? null : toRecord(row);
}

/** نافذة تحوي `now`: البداية شاملة والنهاية غير شاملة، كـ`checkTiming` في التسعير. */
function openAt(now: Date) {
  return {
    startsAt: { lte: now },
    OR: [{ endsAt: null }, { endsAt: { gt: now } }],
  };
}

/**
 * الظاهرة في نافذتها الآن بترتيب العرض: المربوط بعرض تسعير بنافذة ذلك العرض وحالته الفعّالة، وغيره
 * بنافذته. شرط السعر (الباقة تُباع والخصم مطبَّق) يُفحص بعدها بعرض السعر نفسه.
 */
export async function listWindowedShowcaseOffers(
  db: Db,
  clubId: string,
  now: Date,
): Promise<ShowcaseOfferRecord[]> {
  const rows = await db.showcaseOffer.findMany({
    where: {
      clubId,
      visible: true,
      OR: [
        { promotionId: null, ...openAt(now) },
        { promotion: { status: "active", ...openAt(now) } },
      ],
    },
    include: INCLUDE,
    orderBy: [...ORDER],
  });
  return rows.map(toRecord);
}

/**
 * هل الصورة (ببصمتها) لعرض ظاهر في نافذته الآن؟ لخدمة الصور العامة: استعلام صغير واحد بلا شرط السعر
 * (أوسع قليلًا من «يُرسم الآن»: عرض في نافذته وخصمه متوقف تُخدَّم صورته)، والثمن مقبول مقابل ألا يُحسب
 * عرض سعر لكل صورة.
 */
export async function isShowcaseImage(
  db: Db,
  clubId: string,
  hash: string,
  now: Date,
): Promise<boolean> {
  const rows = await db.$queryRaw<{ found: number }[]>`
    SELECT 1 AS found
    FROM showcase_offers so
    JOIN media_assets ma ON ma.id = so.image_asset_id
    LEFT JOIN promotions p ON p.id = so.promotion_id
    CROSS JOIN LATERAL (SELECT
      CASE WHEN so.promotion_id IS NULL THEN so.starts_at ELSE p.starts_at END AS starts,
      CASE WHEN so.promotion_id IS NULL THEN so.ends_at ELSE p.ends_at END AS ends) w
    WHERE so.club_id = ${clubId}::uuid AND so.visible AND ma.sha256 = ${hash}
      AND (so.promotion_id IS NULL OR p.status = 'active')
      AND w.starts <= ${now} AND (w.ends IS NULL OR w.ends > ${now})
    LIMIT 1`;
  return rows.length > 0;
}
