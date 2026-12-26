import "server-only";
import { quoteCart } from "@masar/db";
import type { CouponCode } from "@masar/domain";
import { getDb } from "../db";

/** الحد الأدنى لفاتورة Moyasar (1 ريال = 100 هللة). */
const MIN_ONLINE_TOTAL_MINOR = 100;

/** إجمالي الشراء بعد الكوبون، أو null حين لا يُباع به. */
export async function resolveQuotedTotal(
  slug: string,
  baseAmount: number,
  couponCode: CouponCode | null,
  now: Date,
): Promise<number | null> {
  if (couponCode === null) {
    return baseAmount >= MIN_ONLINE_TOTAL_MINOR ? baseAmount : null;
  }
  const quoted = await quoteCart(getDb(), { planSlug: slug, addonSlugs: [], couponCode }, now);
  if (!quoted.ok || quoted.value.blockers.length > 0) return null;
  const total = quoted.value.total.amountMinor;
  return total >= MIN_ONLINE_TOTAL_MINOR ? total : null;
}
