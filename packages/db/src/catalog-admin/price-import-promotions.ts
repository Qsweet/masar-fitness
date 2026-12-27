/**
 * العروض والكوبونات القائمة على ما يسعّره الاستيراد (القرار 174): سعر أساسي جديد تحت عرض بمبلغ ثابت قد يبيع
 * بخسارة (649 بعرض 500 = 149). كل عرض فعّال ساري أو مجدول يغطي السطر يُحسب سعره بمحرك التسعير نفسه، ولا
 * يُطبَّق الاستيراد وبعضها قائم إلا بإقرار صريح. العرض الموقوف والمسودة والمنتهي لا تدخل.
 */
import {
  DomainError,
  isInScope,
  money,
  promotionEffect,
  type CommercePolicy,
  type ListedProduct,
  type PromotionCandidate,
  type PromotionEffect,
} from "@masar/domain";
import type { Db } from "../client";
import { loadPromotionCandidates } from "../commerce/load-promotions";
import { loadCommercePolicy } from "../commerce/policy";
import type { Tx } from "../commerce/transaction";
import type { PlannedLine } from "./price-import";

export const PROMOTIONS_NOT_ACKNOWLEDGED = "price_import.promotions_not_acknowledged";

export interface LinePromotion {
  readonly promotionId: string;
  readonly name: string;
  /** رمز الكوبون، أو null لعرض تلقائي. */
  readonly code: string | null;
  readonly scope: "all_products" | "listed_products";
  readonly scheduled: boolean;
  readonly startsAt: Date;
  readonly effect: PromotionEffect;
}

export interface LinePromotions {
  readonly lineId: string;
  readonly promotions: readonly LinePromotion[];
}

/** سطر ومنتجه بسعره: ما تُحسب عليه العروض القائمة. */
export interface PromotedLine {
  readonly lineId: string;
  readonly product: ListedProduct;
}

/** منتج جديد لا يغطيه إلا عرض على كل المنتجات: معرّفه هنا لا يطابق أي قائمة. */
const NEW_PRODUCT = "new-product";

function clubProduct(
  productId: string,
  line: Extract<PlannedLine, { action: "create_plan" }>["line"],
  currency: CommercePolicy["currency"],
): ListedProduct {
  return {
    productId,
    kind: "membership",
    listPrice: money(line.priceMinor, currency),
    paidMonths: line.unit === "months" ? line.count : null,
    paidDays: line.unit === "days" ? line.count : null,
  };
}

/** ما يكتب له الاستيراد سعرًا: المسعَّر من جديد والمنتج الجديد. ما لا يتغير سعره لا يدخل. */
function repriced(planned: PlannedLine, currency: CommercePolicy["currency"]): PromotedLine | null {
  const digital = (productId: string, priceMinor: number): ListedProduct => ({
    productId,
    kind: "digital_program",
    listPrice: money(priceMinor, currency),
    paidMonths: null,
    paidDays: null,
  });
  switch (planned.action) {
    case "reprice_plan":
      return {
        lineId: planned.id,
        product: clubProduct(planned.product.id, planned.line, currency),
      };
    case "create_plan":
      return { lineId: planned.id, product: clubProduct(NEW_PRODUCT, planned.line, currency) };
    case "reprice_tier":
      return {
        lineId: planned.id,
        product: digital(planned.offer.productId, planned.line.priceMinor),
      };
    case "create_tier":
      return { lineId: planned.id, product: digital(NEW_PRODUCT, planned.line.priceMinor) };
    case "done":
    case "blocked":
    case "keep_plan":
    case "keep_tier":
      return null;
  }
}

/** الفعّالة التي لم تنتهِ، سارية كانت أو مجدولة. */
async function liveCandidates(
  db: Db | Tx,
  clubId: string,
  now: Date,
): Promise<readonly PromotionCandidate[]> {
  const rows = await db.promotion.findMany({
    where: { clubId, status: "active", OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
    select: { id: true },
    orderBy: [{ startsAt: "asc" }, { id: "asc" }],
  });
  const ids = rows.map((row) => row.id);
  const candidates = await loadPromotionCandidates(db, ids, null);
  return ids.flatMap((id) => candidates.get(id) ?? []);
}

interface PromotionContext {
  readonly db: Db | Tx;
  readonly clubId: string;
  readonly now: Date;
}

/** العروض القائمة على كل منتج في القائمة، بالسعر المحصَّل من محرك التسعير. مشترك مع إطلاق الباقات. */
export async function productPromotions(
  { db, clubId, now }: PromotionContext,
  targets: (currency: CommercePolicy["currency"]) => readonly PromotedLine[],
): Promise<readonly LinePromotions[]> {
  const candidates = await liveCandidates(db, clubId, now);
  if (candidates.length === 0) {
    return [];
  }
  const policy = await loadCommercePolicy(db, clubId);
  return targets(policy.currency).flatMap(({ lineId, product }) => {
    const covering = candidates.filter(({ rule }) => isInScope(rule.scope, product.productId));
    const automatic = covering.filter(({ rule }) => rule.code === null);
    const promotions = covering.map(
      (candidate): LinePromotion => ({
        promotionId: candidate.rule.id,
        name: candidate.rule.name.ar,
        code: candidate.rule.code,
        scope: candidate.rule.scope.kind,
        scheduled: candidate.rule.startsAt.getTime() > now.getTime(),
        startsAt: candidate.rule.startsAt,
        effect: promotionEffect({ product, policy, candidate, automatic, now }),
      }),
    );
    return promotions.length === 0 ? [] : [{ lineId, promotions }];
  });
}

export function linePromotions(
  context: PromotionContext,
  lines: readonly PlannedLine[],
): Promise<readonly LinePromotions[]> {
  return productPromotions(context, (currency) =>
    lines.map((planned) => repriced(planned, currency)).filter((target) => target !== null),
  );
}

/** رفض التطبيق ما دام عرض قائم يغطي سطرًا يُسعَّر ولم يُقرّ به المشغّل. */
export function unacknowledged(
  found: readonly LinePromotions[],
  acknowledged: boolean,
): DomainError | null {
  return found.length > 0 && !acknowledged
    ? new DomainError("conflict", PROMOTIONS_NOT_ACKNOWLEDGED)
    : null;
}
