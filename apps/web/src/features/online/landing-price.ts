import type { ListingPrice } from "@masar/domain";
import { moneyLabel } from "./frame";

/**
 * سعر مدة في قائمة الصفحة التعريفية (القرار 167): ما يُحصَّل الآن، ومعه سعر الكتالوج مشطوبًا حين يسري عليه
 * عرض تلقائي حقيقي. السعر المشطوب من الكتالوج وحده، لا يُكتب باليد.
 */
export function landingTierPrice(
  catalog: { readonly priceMinor: number; readonly currency: string; readonly accessDays: number },
  listing: ListingPrice | undefined,
) {
  const payable = listing?.price.amountMinor ?? catalog.priceMinor;
  const struck = listing?.discount?.listPrice.amountMinor ?? null;
  return {
    ...landingPriceLabels(payable, catalog.currency, catalog.accessDays),
    wasPriceLabel:
      struck !== null && struck > payable ? moneyLabel(struck, catalog.currency) : null,
  };
}

export function landingPriceLabels(totalMinor: number, currency: string, accessDays: number) {
  const dailyMinor = accessDays > 1 ? Math.round(totalMinor / accessDays) : 0;
  return {
    priceLabel: moneyLabel(totalMinor, currency),
    perDayLabel: dailyMinor > 0 ? moneyLabel(dailyMinor, currency) : null,
  };
}
