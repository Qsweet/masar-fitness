import { describe, expect, it } from "vitest";
import { moneyLabel } from "./frame";
import { landingPriceLabels } from "./landing-price";

describe("سعر البرنامج في صفحة العرض", () => {
  it("يعرض الإجمالي التعاقدي بنفسه ومتوسطًا تقريبيًا منفصلًا", () => {
    expect(landingPriceLabels(49_900, "SAR", 42)).toEqual({
      priceLabel: moneyLabel(49_900, "SAR"),
      perDayLabel: moneyLabel(1_188, "SAR"),
    });
  });

  it("يستبعد المتوسط عندما لا يوضح تكلفة الوصول", () => {
    expect(landingPriceLabels(49_900, "SAR", 1).perDayLabel).toBeNull();
    expect(landingPriceLabels(0, "SAR", 42).perDayLabel).toBeNull();
    expect(landingPriceLabels(1, "SAR", 42).perDayLabel).toBeNull();
  });
});
