/** قراءة باقات الخدمات للوحة (القرار 179): كل الحالات، بالسعر والشروط السارية الآن. */
import {
  money,
  type LocalizedText,
  type Money,
  type ProductStatus,
  type ServiceOfferTerms,
} from "@masar/domain";
import type { Db } from "../client";
import { versionsAt } from "../commerce/load-catalog";
import { offerTermsOf } from "../services/entitlement-read";
import { productLockToken } from "./locks";

export interface ServicePackageRow {
  readonly id: string;
  readonly slug: string;
  readonly name: LocalizedText;
  readonly summary: LocalizedText;
  readonly sortOrder: number;
  readonly status: ProductStatus;
  readonly lockToken: string;
  /** السعر والشروط السارية؛ null لباقة بلا نسخة سارية. */
  readonly current: { readonly price: Money; readonly terms: ServiceOfferTerms } | null;
  /** طلبات ختمت هذه الباقة، بكل حالاتها. */
  readonly soldItems: number;
}

async function load(
  db: Db,
  where: { clubId: string; id?: string },
  now: Date,
): Promise<ServicePackageRow[]> {
  const { select, ...versions } = versionsAt(now);
  const rows = await db.product.findMany({
    where: { ...where, kind: "service" },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }, { id: "asc" }],
    include: {
      versions: { ...versions, select: { ...select, serviceOffer: true } },
      _count: { select: { orderItems: true } },
    },
  });
  return rows.map((row) => {
    const version = row.versions[0];
    const offer = version?.serviceOffer ?? null;
    return {
      id: row.id,
      slug: row.slug,
      name: { ar: row.nameAr, en: row.nameEn },
      summary: { ar: row.summaryAr, en: row.summaryEn },
      sortOrder: row.sortOrder,
      status: row.status,
      lockToken: productLockToken(row.updatedAt, version?.id ?? null),
      current:
        version === undefined || offer === null
          ? null
          : { price: money(version.priceMinor, version.currency), terms: offerTermsOf(offer) },
      soldItems: row._count.orderItems,
    };
  });
}

export function listServicePackages(
  db: Db,
  clubId: string,
  now: Date,
): Promise<ServicePackageRow[]> {
  return load(db, { clubId }, now);
}

export async function getServicePackage(
  db: Db,
  clubId: string,
  id: string,
  now: Date,
): Promise<ServicePackageRow | null> {
  return (await load(db, { clubId, id }, now))[0] ?? null;
}
