/** قوائم مكتبة الوسائط: صفحات المكتبة باستعمال كل صورة، وصور المنتقي. */
import type { Db } from "../client";
import { assetOf, type AssetRow, type AssetUsage, type MediaAsset } from "./media";

export interface MediaListItem extends MediaAsset {
  readonly usage: AssetUsage;
}

export interface MediaPage {
  readonly items: readonly MediaListItem[];
  readonly total: number;
}

interface ListedRow extends AssetRow {
  readonly draftSlides: number[];
  readonly releases: number[];
  readonly showcaseOffers: number;
  readonly blog: number;
  readonly coaches: number;
}

/** صور النادي، الأحدث أولًا، بصفحات، واستعمال كلٍّ في الاستعلام نفسه (لا استعلام لكل صورة). */
export async function listMediaAssets(
  db: Db,
  clubId: string,
  page: { readonly offset: number; readonly limit: number },
): Promise<MediaPage> {
  const [rows, total] = await Promise.all([
    db.$queryRaw<ListedRow[]>`
      SELECT ma.id::text AS id, ma.sha256, ma.width, ma.height, ma.bytes,
        ma.variant_widths AS "variantWidths", ma.blur_data_url AS "blurDataUrl",
        ma.dominant_color AS "dominantColor", ma.original_name AS "originalName",
        ma.created_at AS "createdAt",
        ARRAY(SELECT s.position FROM content_slides s
          WHERE s.desktop_asset_id = ma.id OR s.mobile_asset_id = ma.id ORDER BY s.position)
          AS "draftSlides",
        ARRAY(SELECT r.seq FROM content_release_media crm
          JOIN content_releases r ON r.id = crm.release_id
          WHERE crm.asset_id = ma.id ORDER BY r.seq) AS releases,
        (SELECT count(*)::int FROM showcase_offers so WHERE so.image_asset_id = ma.id)
          AS "showcaseOffers",
        ((SELECT count(*)::int FROM blog_version_media bvm WHERE bvm.asset_id = ma.id)
          + (SELECT count(*)::int FROM people pp WHERE pp.photo_asset_id = ma.id)) AS blog,
        (SELECT count(*)::int FROM service_coaches sc WHERE sc.photo_asset_id = ma.id) AS coaches
      FROM media_assets ma WHERE ma.club_id = ${clubId}::uuid
      ORDER BY ma.created_at DESC, ma.id LIMIT ${page.limit} OFFSET ${page.offset}`,
    db.mediaAsset.count({ where: { clubId } }),
  ]);
  return {
    total,
    items: rows.map((row) => ({
      ...assetOf(row),
      usage: {
        draftSlides: row.draftSlides,
        releases: row.releases,
        showcaseOffers: row.showcaseOffers,
        blog: row.blog,
        coaches: row.coaches,
      },
    })),
  };
}

/** صور النادي لمنتقي الشريحة (بلا الاستعمال)، الأحدث أولًا، حتى `limit`. */
export async function listMediaImages(
  db: Db,
  clubId: string,
  limit: number,
): Promise<MediaAsset[]> {
  const rows = await db.mediaAsset.findMany({
    where: { clubId },
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    take: limit,
  });
  return rows.map(assetOf);
}
