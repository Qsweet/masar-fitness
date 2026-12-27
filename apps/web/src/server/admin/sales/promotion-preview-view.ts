import type { PromotionPreviewFacts, PreviewProduct } from "@masar/db";
import {
  automaticZeroedProducts,
  finalPriceDiscount,
  money,
  previewPromotion,
  type Money,
  type PromotionCandidate,
  type PromotionPreview,
} from "@masar/domain";
import { getAdminDictionary } from "@/i18n/admin";
import { formatDateTime } from "@/i18n/admin/format";
import { fill } from "@/i18n/fill";
import { formatNumber, moneyText } from "@/i18n/format";

/** جمل المعاينة من نتيجة محرك التسعير. منطق صرف: لا يحسب سعرًا، يصف ما حسبه المحرك. */
export interface PreviewLine {
  readonly id: string;
  readonly text: string;
  readonly warning?: string;
}

export interface PromotionPreviewView {
  /** حين لا توجد سطور: لماذا. */
  readonly message?: string;
  readonly lines: readonly PreviewLine[];
  /** «ومنتجات أخرى عددها n». */
  readonly more?: string;
}

export interface PreviewViewFacts extends PromotionPreviewFacts {
  readonly candidate: PromotionCandidate;
  readonly at: Date;
  readonly now: Date;
  readonly timeZone: string;
}

export const PREVIEW_MAX_LINES = 6;
const PERCENT = 100;

function words() {
  return getAdminDictionary().sales.promotions.form.preview;
}

const amount = (value: Money): string => moneyText(value, "ar");

/** شروط تجعل الجملة صادقة: كوبون، عضو، بداية مجدولة، حد لكل عميل. */
function conditions(facts: PreviewViewFacts, product: PreviewProduct): string {
  const { rule } = facts.candidate;
  const text = words();
  const parts = [
    facts.at > facts.now
      ? fill(text.from, { date: formatDateTime(facts.at, facts.timeZone) })
      : null,
    rule.code === null ? null : text.withCoupon,
    rule.audience === "active_member" ? text.forMembers : null,
    rule.maxRedemptionsPerCustomer === null ? null : text.afterPhone,
    product.kind === "addon" ? text.asAddon : null,
  ].filter((part) => part !== null);
  return parts.map((part) => `${part}، `).join("");
}

function otherName(other: PromotionCandidate, facts: PreviewViewFacts): string {
  const { name, endsAt } = other.rule;
  return endsAt === null
    ? `«${name.ar}»`
    : `«${name.ar}» ${fill(words().until, { date: formatDateTime(endsAt, facts.timeZone) })}`;
}

function priceValues(product: PreviewProduct, charged: Money) {
  const base = product.listPrice;
  const off = money(base.amountMinor - charged.amountMinor, base.currency);
  return { price: amount(charged), base: amount(base), off: amount(off) };
}

/** السعر النهائي المكتوب لا ينزل عن سعر المنتج: قاعدة التحقق نفسها عند الحفظ. */
function finalPriceTooHigh(facts: PreviewViewFacts, product: PreviewProduct): Money | null {
  const { discount } = facts.candidate.rule;
  if (discount.kind !== "fixed_amount" || discount.finalPrice === undefined) {
    return null;
  }
  return finalPriceDiscount(discount.finalPrice, product.listPrice).ok ? null : discount.finalPrice;
}

/** يجعل المنتج مجانيًا: حارس العرض التلقائي، أو رفض المحرك لسلة صفرية مع الكوبون. */
function zeroes(facts: PreviewViewFacts, product: PreviewProduct, result: PromotionPreview) {
  const { rule } = facts.candidate;
  const guarded = automaticZeroedProducts(rule, [
    { id: product.productId, name: product.name, price: product.listPrice },
  ]);
  if (guarded.length > 0) {
    return words().zeroAutomatic;
  }
  return result.reason === "cart.zero_total" ? words().zeroCoupon : null;
}

function halfWarning(product: PreviewProduct, result: PromotionPreview): string | undefined {
  const base = product.listPrice.amountMinor;
  const off = base - (result.charged?.amountMinor ?? base);
  if (!result.applied || off * 2 <= base) {
    return undefined;
  }
  return fill(words().overHalf, { percent: String(Math.floor((off * PERCENT) / base)) });
}

/** العرض لم يدخل السعر: غلبه عرض آخر، أو رفضه المحرك. */
function notAppliedText(
  facts: PreviewViewFacts,
  product: PreviewProduct,
  result: PromotionPreview,
): string {
  const text = words();
  const charged = result.charged ?? product.listPrice;
  const values = priceValues(product, charged);
  if (result.other !== null) {
    const template = facts.candidate.rule.code === null ? text.beaten : text.beatsCoupon;
    return fill(template, { ...values, name: otherName(result.other, facts) });
  }
  const reasons: Readonly<Record<string, string>> = {
    "promotion.ended": text.ended,
    "promotion.exhausted": text.exhausted,
  };
  return fill(reasons[result.reason ?? ""] ?? text.noDiscount, values);
}

function describe(facts: PreviewViewFacts, product: PreviewProduct): PreviewLine {
  const text = words();
  const { candidate, others, policy, at } = facts;
  const result = previewPromotion({ product, policy, candidate, others, at });
  const line = (sentence: string, warning?: string): PreviewLine => ({
    id: product.productId,
    text: `${product.name.ar}: ${sentence}`,
    ...(warning === undefined ? {} : { warning }),
  });
  const zero = zeroes(facts, product, result);
  if (zero !== null) {
    const base = amount(product.listPrice);
    return line(`${conditions(facts, product)}${fill(text.zero, { base })}`, zero);
  }
  const high = finalPriceTooHigh(facts, product);
  if (high !== null) {
    const values = { final: amount(high), base: amount(product.listPrice) };
    const sentence = fill(text.finalNotBelow, values);
    return result.other === null
      ? line(sentence, text.noDiscountWarning)
      : line(`${sentence} ${notAppliedText(facts, product, result)}`, text.noDiscountWarning);
  }
  if (!result.applied || result.charged === null) {
    return line(notAppliedText(facts, product, result), text.notAppliedWarning);
  }
  const values = priceValues(product, result.charged);
  const stacked =
    result.other === null ? "" : fill(text.stacked, { name: otherName(result.other, facts) });
  const sentence = `${conditions(facts, product)}${fill(text.pays, values)}${stacked}`;
  return line(sentence, halfWarning(product, result));
}

/** السطور ذات التحذير أولًا، فلا يختفي تحذير خلف «ومنتجات أخرى». */
export function previewLines(facts: PreviewViewFacts): PromotionPreviewView {
  const all = facts.products.map((product) => describe(facts, product));
  if (all.length === 0) {
    return { message: words().noProducts, lines: [] };
  }
  const warned = all.filter((line) => line.warning !== undefined);
  const lines = [...warned, ...all.filter((line) => line.warning === undefined)].slice(
    0,
    PREVIEW_MAX_LINES,
  );
  const hidden = all.length - lines.length;
  if (hidden === 0) {
    return { lines };
  }
  const hiddenWarned = Math.max(warned.length - PREVIEW_MAX_LINES, 0);
  const more = fill(words().more, { count: formatNumber(hidden) });
  return {
    lines,
    more:
      hiddenWarned === 0
        ? more
        : `${more} ${fill(words().moreWarned, { count: formatNumber(hiddenWarned) })}`,
  };
}
