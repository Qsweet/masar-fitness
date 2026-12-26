import { describe, expect, it } from "vitest";
import { moneyLabel } from "./frame";
import { money } from "@masar/domain";
import { landingPriceLabels, landingTierPrice } from "./landing-price";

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

it("المبلغ بأرقام 0-9، والصحيح بلا كسور", () => {
  expect(moneyLabel(154_900, "SAR")).toMatch(/1,549\s/u);
  expect(moneyLabel(1_188, "SAR")).toMatch(/11\.88\s/u);
  expect(moneyLabel(154_900, "SAR")).not.toMatch(/[٠-٩]|\.00/u);
});

describe("سعر المدة مع عرض (القرار 167)", () => {
  const catalog = { priceMinor: 154_900, currency: "SAR", accessDays: 90 };
  const promotionName = { ar: "عرض", en: "Offer" };

  it("بلا عرض: سعر الكتالوج وحده بلا شطب", () => {
    expect(landingTierPrice(catalog, undefined)).toMatchObject({
      priceLabel: moneyLabel(154_900, "SAR"),
      wasPriceLabel: null,
    });
    const plain = { price: money(154_900), discount: null };
    expect(landingTierPrice(catalog, plain).wasPriceLabel).toBeNull();
  });

  it("عرض حقيقي: السعر المحصَّل، وسعر الكتالوج مشطوبًا، والمتوسط اليومي من المحصَّل", () => {
    const listing = {
      price: money(64_900),
      discount: { listPrice: money(154_900), promotionName, endsAt: null },
    };
    expect(landingTierPrice(catalog, listing)).toEqual({
      priceLabel: moneyLabel(64_900, "SAR"),
      perDayLabel: moneyLabel(721, "SAR"),
      wasPriceLabel: moneyLabel(154_900, "SAR"),
    });
  });

  it("سعر مشطوب لا يزيد على المحصَّل لا يُعرض", () => {
    const listing = {
      price: money(154_900),
      discount: { listPrice: money(154_900), promotionName, endsAt: null },
    };
    expect(landingTierPrice(catalog, listing).wasPriceLabel).toBeNull();
  });
});
