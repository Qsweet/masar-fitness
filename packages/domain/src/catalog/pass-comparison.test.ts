import { describe, expect, it } from "vitest";
import { money } from "../money";
import type { MembershipPass } from "./membership-plan";
import { bestValuePass, passComparison } from "./pass-comparison";

const POOL = { ar: "المسبح", en: "Pool" };

function pass(slug: string, paidDays: number, priceMinor: number): MembershipPass {
  return {
    slug,
    name: { ar: slug, en: slug },
    summary: { ar: "", en: "" },
    price: money(priceMinor),
    paidDays,
    startRule: "on_payment",
    benefits: [POOL],
  };
}

const DAY = pass("day", 1, 11_500);
const WEEK = pass("week", 7, 22_700);

describe("passComparison", () => {
  it("سعر تذكرة اليوم × الأيام ناقص السعر، ونصيب اليوم بتقريب واحد", () => {
    expect(passComparison(WEEK, [DAY, WEEK])).toEqual({
      days: 7,
      saving: money(57_800),
      perDay: money(3_200),
      perDayExact: false,
    });
    expect(passComparison(pass("w", 7, 21_000), [DAY])).toMatchObject({
      perDay: money(3_000),
      perDayExact: true,
    });
  });

  it("السعر المحصَّل لا سعر القائمة، في التذكرتين", () => {
    const discount = {
      listPrice: money(11_500),
      promotionName: { ar: "عرض", en: "Offer" },
      endsAt: null,
    };
    const cheaperDay: MembershipPass = { ...DAY, price: money(5_000), discount };
    expect(passComparison(WEEK, [cheaperDay, WEEK])?.saving).toEqual(money(12_300));
  });

  it("المرجع أرخص تذكرة يوم، فلا مبالغة", () => {
    const passes = [DAY, pass("cheap-day", 1, 4_000), WEEK];
    expect(passComparison(WEEK, passes)?.saving).toEqual(money(5_300));
  });

  it.each([
    ["لا تذكرة يوم", WEEK, [WEEK]],
    ["تذكرة اليوم نفسها", DAY, [DAY, WEEK]],
    ["لا فرق", pass("w", 7, 80_500), [DAY]],
    ["أغلى من تذاكر يومية", pass("w", 7, 80_501), [DAY]],
    ["مزايا مختلفة", { ...WEEK, benefits: [POOL, { ar: "الساونا", en: "Sauna" }] }, [DAY]],
  ])("%s: لا مقارنة", (_, subject, passes) => {
    expect(passComparison(subject, passes)).toBeUndefined();
  });
});

describe("bestValuePass", () => {
  it("الأرخص لليوم بين ما له توفير", () => {
    const fortnight = pass("fortnight", 14, 40_000);
    expect(bestValuePass([DAY, WEEK, fortnight])?.slug).toBe("fortnight");
    expect(bestValuePass([DAY, WEEK, pass("fortnight", 14, 45_400)])?.slug).toBe("week");
  });

  it("لا إبراز بلا توفير حقيقي", () => {
    expect(bestValuePass([DAY])).toBeUndefined();
    expect(bestValuePass([WEEK])).toBeUndefined();
    expect(bestValuePass([DAY, pass("w", 7, 90_000)])).toBeUndefined();
  });
});
