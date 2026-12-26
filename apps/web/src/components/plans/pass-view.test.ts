import { money, type MembershipPass } from "@masar/domain";
import { describe, expect, it } from "vitest";
import { toLineView } from "@/components/checkout/checkout-view";
import { CONTACT_DEFAULT } from "@/config/site-settings/club";
import { formatPassDays } from "@/i18n/format";
import { passValidityText } from "./pass-validity";
import { toPassViews } from "./pass-view";

const LATE_EVENING = new Date("2026-12-31T21:30:00Z");
const DAY: MembershipPass = {
  slug: "day-pass",
  name: { ar: "تذكرة يوم", en: "Day pass" },
  summary: { ar: "دخول ليوم", en: "One day" },
  price: money(11_500),
  paidDays: 1,
  startRule: "on_payment",
  benefits: [{ ar: "المسبح", en: "Pool" }],
};
const WEEK: MembershipPass = { ...DAY, slug: "week-pass", paidDays: 7, price: money(22_700) };

describe("formatPassDays", () => {
  it.each([
    [1, "يوم واحد", "1 day"],
    [2, "يومان", "2 days"],
    [7, "أسبوع واحد", "1 week"],
    [14, "أسبوعان", "2 weeks"],
    [21, "3 أسابيع", "3 weeks"],
    [10, "10 أيام", "10 days"],
    [11, "11 يومًا", "11 days"],
  ])("%d", (days, ar, en) => {
    expect([formatPassDays(days, "ar"), formatPassDays(days, "en")]).toEqual([ar, en]);
  });
});

describe("toPassViews", () => {
  it("المدة والسعر من التذكرة، وبلا سطر شهري ولا تجميد ولا مقارنة", () => {
    const context = {
      locale: "ar" as const,
      checkoutEnabled: true,
      contact: CONTACT_DEFAULT,
      now: LATE_EVENING,
    };
    const [day, week] = toPassViews([DAY, WEEK], context);
    expect(day).toMatchObject({
      slug: "day-pass",
      name: "تذكرة يوم",
      durationText: "يوم واحد",
      validityText: "صالحة ليوم الشراء نفسه حتى منتصف الليل",
      href: "/memberships#passes",
      purchase: { kind: "cart", slug: "day-pass", locale: "ar" },
      monthlyText: undefined,
      freezeText: undefined,
      savingsText: undefined,
      offer: undefined,
      benefits: ["المسبح"],
    });
    expect(day?.price.amount).toBe("115");
    expect(week?.durationText).toBe("أسبوع واحد");
  });

  it("الشراء مغلق: واتساب، والإنجليزية بمسارها", () => {
    const [view] = toPassViews([DAY], {
      locale: "en",
      checkoutEnabled: false,
      contact: CONTACT_DEFAULT,
    });
    expect(view?.purchase.kind).toBe("whatsapp");
    expect(view?.href).toBe("/en/memberships#passes");
    expect(view?.durationText).toBe("1 day");
  });

  it("السعر المشطوب من عرض تلقائي حقيقي وحده (القرار 167)", () => {
    const discounted: MembershipPass = {
      ...DAY,
      price: money(9_900),
      discount: {
        listPrice: money(11_500),
        promotionName: { ar: "عرض", en: "Offer" },
        endsAt: null,
      },
    };
    const [view] = toPassViews([discounted], {
      locale: "ar",
      checkoutEnabled: true,
      contact: CONTACT_DEFAULT,
    });
    expect(view?.offer?.listPrice.amount).toBe("115");
    expect(view?.price.amount).toBe("99");
  });
});

describe("آخر يوم صالح قبل الشراء", () => {
  // 21:30 بتوقيت غرينتش يوم 31 ديسمبر = 00:30 يوم 1 يناير في الرياض
  it("من يوم الدفع: اليوم نفسه، والأسبوع بآخر يوم له بتقويم الرياض", () => {
    expect(passValidityText(DAY, "ar", LATE_EVENING)).toBe(
      "صالحة ليوم الشراء نفسه حتى منتصف الليل",
    );
    expect(passValidityText(DAY, "en", LATE_EVENING)).toBe(
      "Valid on the day of purchase only, until midnight",
    );
    expect(passValidityText(WEEK, "ar", LATE_EVENING)).toContain("7 يناير 2027");
    expect(passValidityText(WEEK, "en", LATE_EVENING)).toContain("7 January 2027");
  });

  it.each(["on_first_visit", null] as const)("قاعدة %s: لا يُكتب آخر يوم", (startRule) => {
    for (const pass of [DAY, WEEK]) {
      expect(passValidityText({ ...pass, startRule }, "ar", LATE_EVENING)).toBeUndefined();
    }
  });
});

describe("سطر الشراء والطلب", () => {
  const line = { slug: "x", name: DAY.name, bonusMonths: 0, listPrice: DAY.price };

  it("التذكرة بأيامها، والباقة بأشهرها، وغير الاشتراك بلا مدة", () => {
    expect(toLineView({ ...line, paidMonths: null, paidDays: 7 }, "ar").detail).toBe("أسبوع واحد");
    expect(toLineView({ ...line, paidMonths: 3, paidDays: null }, "ar").detail).toBe("3 أشهر");
    expect(toLineView({ ...line, paidMonths: null, paidDays: null }, "ar").detail).toBeUndefined();
  });
});
