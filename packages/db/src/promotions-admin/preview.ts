/** حقائق معاينة العرض في اللوحة: قراءة فقط، بلا أقفال. الحساب في `previewPromotion` بالمجال. */
import {
  money,
  type CommercePolicy,
  type ListedProduct,
  type LocalizedText,
  type PromotionCandidate,
  type PromotionScope,
} from "@masar/domain";
import type { Db } from "../client";
import { versionsAt } from "../commerce/load-catalog";
import { loadCandidateIds, loadPromotionCandidates } from "../commerce/load-promotions";
import { loadCommercePolicy } from "../commerce/policy";

export type PreviewProduct = ListedProduct & { readonly name: LocalizedText };

export interface PromotionPreviewFacts {
  readonly policy: CommercePolicy;
  /** منتجات النطاق التي لها سعر لحظة `at`، بترتيب العرض. */
  readonly products: readonly PreviewProduct[];
  /** العروض التلقائية السارية لحظة `at` على هذه المنتجات، دون العرض نفسه. */
  readonly others: readonly PromotionCandidate[];
}

export interface PromotionPreviewRequest {
  readonly clubId: string;
  /** العرض المعاين: لا ينافس نفسه. */
  readonly promotionId: string;
  readonly scope: PromotionScope;
  readonly at: Date;
}

/** «كل المنتجات» = النشطة غير الخدمية وغير الإضافات (الإضافة لا تُشترى وحدها)؛ القائمة كما سُمّيت. */
async function loadProducts(db: Db, request: PromotionPreviewRequest): Promise<PreviewProduct[]> {
  const { scope, clubId } = request;
  const rows = await db.product.findMany({
    where: {
      clubId,
      ...(scope.kind === "all_products"
        ? { status: "active", kind: { notIn: ["assessed_service", "service", "addon"] } }
        : { id: { in: [...scope.productIds] }, kind: { not: "assessed_service" } }),
    },
    orderBy: [{ kind: "asc" }, { sortOrder: "asc" }, { createdAt: "asc" }],
    select: {
      id: true,
      kind: true,
      nameAr: true,
      nameEn: true,
      versions: versionsAt(request.at),
    },
  });
  return rows.flatMap((row) => {
    const version = row.versions[0];
    return version === undefined || row.kind === "assessed_service"
      ? []
      : [
          {
            productId: row.id,
            kind: row.kind,
            name: { ar: row.nameAr, en: row.nameEn },
            listPrice: money(version.priceMinor, version.currency),
            paidMonths: version.durationMonths,
            paidDays: version.durationDays,
          },
        ];
  });
}

export async function loadPromotionPreviewFacts(
  db: Db,
  request: PromotionPreviewRequest,
): Promise<PromotionPreviewFacts> {
  const { clubId, at } = request;
  const [policy, products] = await Promise.all([
    loadCommercePolicy(db, clubId),
    loadProducts(db, request),
  ]);
  const productIds = products.map((product) => product.productId);
  const ids = await loadCandidateIds(db, clubId, productIds, null, at);
  const otherIds = ids.automaticIds.filter((id) => id !== request.promotionId);
  const others = await loadPromotionCandidates(db, otherIds, null);
  return { policy, products, others: [...others.values()] };
}
