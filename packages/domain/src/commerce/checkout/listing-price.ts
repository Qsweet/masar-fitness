import type { PriceDiscount } from "../../catalog/membership-plan";
import type { Money } from "../../money";
import type { CartLine, PromotionCandidate, PurchasableKind } from "../pricing";
import type { CommercePolicy } from "./commerce-policy";
import { buildQuote } from "./quote";

/**
 * سعر القائمة المعروض (القرار 167): «بعد الخصم» هو إجمالي عرض السعر `buildQuote` نفسه الذي تعرضه
 * صفحة الشراء لزائر مجهول يشتري هذا المنتج وحده بلا إضافات ولا كوبون. فلا يُشطب سعر لعرض بكوبون، ولا
 * لعرض مقيَّد بجمهور أو بحد لكل عميل (المكانة `unknown`)، ولا لعرض خارج نافذته أو نطاقه أو استُنفد.
 */
export interface ListingContext {
  readonly policy: CommercePolicy;
  /** العروض التلقائية المرشّحة باستخدامها النشط، كما تُحمَّل لعرض السعر. */
  readonly automatic: readonly PromotionCandidate[];
  readonly now: Date;
  /** سعر من ثبتت عضويته (القرار 181). القوائم العامة لا تمرّره. */
  readonly activeMember?: boolean;
}

export interface ListedProduct {
  readonly productId: string;
  readonly kind: PurchasableKind;
  /** سعر النسخة السارية شامل الضريبة. */
  readonly listPrice: Money;
  readonly paidMonths: number | null;
  readonly paidDays: number | null;
}

export interface ListingPrice {
  /** ما يُحصَّل الآن. */
  readonly price: Money;
  readonly discount: PriceDiscount | null;
}

/** سطر سلة بالحقول التي يقرؤها التسعير؛ النصوص والمزايا لا تدخل في أي حساب. */
export function listingLine(product: ListedProduct): CartLine {
  const blank = { ar: "", en: "" };
  return {
    productId: product.productId,
    versionId: product.productId,
    kind: product.kind,
    slug: product.productId,
    name: blank,
    summary: blank,
    benefits: [],
    listPrice: product.listPrice,
    paidMonths: product.paidMonths,
    paidDays: product.paidDays,
    bonusMonths: 0,
    sortOrder: 0,
  };
}

/** هل يُسعَّر المنتج وحده بهذا السياق؟ بلا عروض، أو اشتراك بلا مدة: لا. */
function isPriceable(product: ListedProduct, context: ListingContext | null): boolean {
  const unpriceable =
    product.kind === "membership" && product.paidMonths === null && product.paidDays === null;
  return context !== null && context.automatic.length > 0 && !unpriceable;
}

/**
 * السعر المعروض لمنتج واحد. بلا سياق (لا عرض تلقائي سارٍ) أو حين يرفض العرضُ السلةَ (إضافة لا تُشترى
 * وحدها، مبلغ خارج المدى) يبقى سعر القائمة بلا خصم.
 */
export function listingPrice(product: ListedProduct, context: ListingContext | null): ListingPrice {
  const plain: ListingPrice = { price: product.listPrice, discount: null };
  if (context === null || !isPriceable(product, context)) {
    return plain;
  }
  const quote = buildQuote({
    primary: listingLine(product),
    addons: [],
    attachableAddonProductIds: [],
    policy: context.policy,
    automatic: context.automatic,
    coupon: { kind: "none" },
    now: context.now,
    activeMember: context.activeMember ?? false,
  });
  const applied = quote.ok ? quote.value.discounts[0] : undefined;
  if (!quote.ok || applied === undefined) {
    return plain;
  }
  const { total } = quote.value;
  if (total.amountMinor >= product.listPrice.amountMinor) {
    return plain;
  }
  const rule = context.automatic.find((candidate) => candidate.rule.id === applied.promotionId);
  return {
    price: total,
    discount: {
      listPrice: product.listPrice,
      promotionName: applied.name,
      endsAt: rule?.rule.endsAt ?? null,
    },
  };
}
