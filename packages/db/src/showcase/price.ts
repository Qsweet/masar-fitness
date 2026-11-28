/**
 * سعر عرض الواجهة (القرار 116): عرض سعر سلة بالباقة وحدها بمحرك الطلب نفسه (`quoteCart`) في اللحظة
 * نفسها. المربوط بعرض تسعير لا يُعرض إلا وخصم ذلك العرض داخل السعر فعلًا، فإن توقف الخصم (انتهى أو
 * أوقف أو استُنفد) اختفى العرض في الطلب نفسه: لا سعر معروض لا يُدفع.
 */
import { SHOWCASE_PUBLIC_MAX, type Money } from "@masar/domain";
import type { Db } from "../client";
import { quoteCart } from "../commerce/quote";
import { listWindowedShowcaseOffers, type ShowcaseOfferRecord } from "./read";

export interface ShowcaseQuote {
  /** سعر الباقة قبل الخصم. */
  readonly list: Money;
  readonly total: Money;
}

/** شرط السعر الآن: null لعرض بلا باقة، أو `{ applies, quote }`. */
export interface ShowcasePricing {
  readonly applies: boolean;
  readonly quote: ShowcaseQuote | null;
}

export async function priceShowcaseOffer(
  db: Db,
  record: ShowcaseOfferRecord,
  now: Date,
): Promise<ShowcasePricing> {
  if (record.product === null) {
    return { applies: true, quote: null };
  }
  const quoted = await quoteCart(
    db,
    { planSlug: record.product.slug, addonSlugs: [], couponCode: null },
    now,
  );
  if (!quoted.ok) {
    return { applies: false, quote: null };
  }
  const { promotionId } = record.content;
  const discounted =
    promotionId === null ||
    quoted.value.discounts.some((discount) => discount.promotionId === promotionId);
  const quote = { list: quoted.value.subtotal, total: quoted.value.total };
  return { applies: discounted, quote: discounted ? quote : null };
}

export interface LiveShowcaseOffer {
  readonly record: ShowcaseOfferRecord;
  /** null لعرض بلا باقة. */
  readonly quote: ShowcaseQuote | null;
}

/** ما يُرسم في الموقع الآن: الظاهر في نافذته وشرط سعره محقق، بترتيب العرض وحتى حد الواجهة. */
export async function listLiveShowcaseOffers(
  db: Db,
  clubId: string,
  now: Date,
): Promise<LiveShowcaseOffer[]> {
  const records = await listWindowedShowcaseOffers(db, clubId, now);
  const priced = await Promise.all(
    records.map(async (record) => ({ record, pricing: await priceShowcaseOffer(db, record, now) })),
  );
  return priced
    .filter((entry) => entry.pricing.applies)
    .slice(0, SHOWCASE_PUBLIC_MAX)
    .map((entry) => ({ record: entry.record, quote: entry.pricing.quote }));
}
