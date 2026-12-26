/**
 * سياق السعر المعروض في القوائم (القرار 166): العروض التلقائية السارية الآن على هذه المنتجات، بالاستعلام
 * نفسه الذي يحمّلها لعرض السعر (`loadCandidateIds`) وباستخدامها النشط، وسياسة النادي. قراءة بلا أقفال.
 * بلا عرض تلقائي سارٍ: استعلام واحد يرجع فارغًا ولا شيء بعده.
 */
import {
  listingPrice,
  type ListedProduct,
  type ListingContext,
  type ListingPrice,
} from "@masar/domain";
import type { Db } from "../client";
import { loadCandidateIds, loadPromotionCandidates, toPromotionFacts } from "./load-promotions";
import { loadCommercePolicy } from "./policy";

export async function loadListingContext(
  db: Db,
  clubId: string,
  productIds: readonly string[],
  now: Date,
): Promise<ListingContext | null> {
  if (productIds.length === 0) {
    return null;
  }
  const ids = await loadCandidateIds(db, clubId, productIds, null, now);
  if (ids.automaticIds.length === 0) {
    return null;
  }
  const [candidates, policy] = await Promise.all([
    loadPromotionCandidates(db, ids.automaticIds, null),
    loadCommercePolicy(db, clubId),
  ]);
  return { policy, automatic: toPromotionFacts(ids, null, candidates).automatic, now };
}

/** السعر المعروض لمنتجات نادٍ واحد، بمعرّف المنتج: للوحة (الجدول وصفحة المنتج). */
export async function listingPrices(
  db: Db,
  clubId: string,
  products: readonly ListedProduct[],
  now: Date,
): Promise<Map<string, ListingPrice>> {
  const context = await loadListingContext(
    db,
    clubId,
    products.map((product) => product.productId),
    now,
  );
  return new Map(products.map((product) => [product.productId, listingPrice(product, context)]));
}
