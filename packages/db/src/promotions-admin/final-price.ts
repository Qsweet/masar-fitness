/**
 * عرض بسعر نهائي لمنتج واحد (القرار 174): المالك يكتب السعر الذي يدفعه العميل، والخادم يشتق الخصم من سعر
 * النسخة السارية لحظة الحفظ ويرفض سعرًا لا ينزل عنه. السعر المشطوب يبقى من الكتالوج وحده (القرار 167).
 * المخزَّن: `final_price_minor` (الشرط)، و`amount_minor` المشتق (ما تطبّقه صورة لا تعرف العمود).
 */
import {
  DomainError,
  err,
  finalPriceDiscount,
  money,
  ok,
  type Money,
  type PromotionDiscount,
  type PromotionDraft,
  type Result,
} from "@masar/domain";
import { versionsAt } from "../commerce/load-catalog";
import type { Tx } from "../commerce/transaction";

export function finalPriceMinorOf(discount: PromotionDiscount): number | null {
  return discount.kind === "fixed_amount" ? (discount.finalPrice?.amountMinor ?? null) : null;
}

function refuse(reason: string): Result<never, DomainError> {
  return err(new DomainError("validation", reason, { field: "finalPrice" }));
}

/** الخصم المحفوظ لعرض قائم سعره النهائي هو المرسَل نفسه، أو null. */
async function unchangedDiscount(
  tx: Tx,
  input: { readonly clubId: string; readonly promotionId?: string },
  finalPrice: Money,
): Promise<PromotionDiscount | null> {
  if (input.promotionId === undefined) {
    return null;
  }
  const row = await tx.promotion.findFirst({
    where: { id: input.promotionId, clubId: input.clubId },
    select: { finalPriceMinor: true, amountMinor: true },
  });
  const amountMinor = row?.finalPriceMinor === finalPrice.amountMinor ? row.amountMinor : null;
  return amountMinor === null
    ? null
    : { kind: "fixed_amount", amount: money(amountMinor, finalPrice.currency), finalPrice };
}

/**
 * يكمل مسودة السعر النهائي بخصمها المشتق من سعر الكتالوج الآن. مسودة بغير سعر نهائي تعود كما هي. يُستدعى
 * أول المعاملة قبل أي فحص يقرأ الخصم.
 */
export async function resolveFinalPrice(
  tx: Tx,
  input: {
    readonly clubId: string;
    readonly draft: PromotionDraft;
    readonly now: Date;
    /** عند التعديل: سعر نهائي لم يتغير يبقى بخصمه المحفوظ ولا يُعاد فحصه بسعر الكتالوج. */
    readonly promotionId?: string;
  },
): Promise<Result<PromotionDraft, DomainError>> {
  const { draft, clubId, now } = input;
  const { discount, scope } = draft;
  if (discount.kind !== "fixed_amount" || discount.finalPrice === undefined) {
    return ok(draft);
  }
  const kept = await unchangedDiscount(tx, input, discount.finalPrice);
  if (kept !== null) {
    return ok({ ...draft, discount: kept });
  }
  const [productId, ...others] = scope.kind === "listed_products" ? scope.productIds : [];
  if (productId === undefined || others.length > 0) {
    return err(
      new DomainError("validation", "promotion.final_price_one_product", { field: "scope" }),
    );
  }
  const product = await tx.product.findFirst({
    where: { id: productId, clubId },
    select: { versions: versionsAt(now) },
  });
  const version = product?.versions[0];
  if (version === undefined) {
    return refuse("promotion.final_price_no_base");
  }
  const resolved = finalPriceDiscount(
    discount.finalPrice,
    money(version.priceMinor, version.currency),
  );
  return resolved.ok ? ok({ ...draft, discount: resolved.value }) : resolved;
}
