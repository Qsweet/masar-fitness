import "server-only";
import { listServiceCoaches, listServicePackages } from "@masar/db";
import { SERVICE_CATEGORIES, type ServiceCategory, type ServiceSaleGap } from "@masar/domain";
import { getDb } from "../../db";
import { getServiceSaleGaps } from "../../services/sale-gate";

export interface PackageReadiness {
  readonly id: string;
  readonly name: string;
  readonly gaps: readonly ServiceSaleGap[];
}

export interface ServiceOverview {
  readonly category: ServiceCategory;
  /** باقة واحدة على الأقل يستطيع العميل شراءها الآن. */
  readonly onSale: boolean;
  /** كل الباقات، ومنها المخفية. */
  readonly total: number;
  readonly published: readonly PackageReadiness[];
  readonly activeCoaches: number;
}

/** حال كل خدمة كما تراها بوابة البيع نفسها (`getServiceSaleGaps`): لا قائمة ثانية في اللوحة. */
export async function loadServicesOverview(clubId: string): Promise<ServiceOverview[]> {
  const db = getDb();
  const [packages, coaches] = await Promise.all([
    listServicePackages(db, clubId, new Date()),
    listServiceCoaches(db, clubId),
  ]);
  return Promise.all(
    SERVICE_CATEGORIES.map(async (category) => {
      const rows = packages.filter((row) => row.current?.terms.category === category);
      const published = await Promise.all(
        rows
          .filter((row) => row.status === "active")
          .map(async (row) => ({
            id: row.id,
            name: row.name.ar,
            gaps: (await getServiceSaleGaps(row.slug)) ?? [],
          })),
      );
      return {
        category,
        onSale: published.some((row) => row.gaps.length === 0),
        total: rows.length,
        published,
        activeCoaches: coaches.filter((coach) => coach.active && coach.category === category)
          .length,
      };
    }),
  );
}
