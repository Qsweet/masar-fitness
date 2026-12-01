import { moneyLabel } from "./frame";

export function landingPriceLabels(totalMinor: number, currency: string, accessDays: number) {
  const dailyMinor = accessDays > 1 ? Math.round(totalMinor / accessDays) : 0;
  return {
    priceLabel: moneyLabel(totalMinor, currency),
    perDayLabel: dailyMinor > 0 ? moneyLabel(dailyMinor, currency) : null,
  };
}
