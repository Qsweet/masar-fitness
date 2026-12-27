import { money, type MembershipPass } from "@masar/domain";
import { describe, expect, it } from "vitest";
import { toLineView } from "@/components/checkout/checkout-view";
import { CONTACT_DEFAULT } from "@/config/site-settings/club";
import { formatPassDays } from "@/i18n/format";
import { passCardValidityText, passValidityText } from "./pass-validity";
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
      validityText: "حتى منتصف الليل يوم الشراء",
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
    expect(week?.validityText).toBe("7\u00a0أيام، آخرها 7\u00a0يناير\u00a02027");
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

describe("سطر التوفير والمرافق على التذكرة", () => {
  const context = { locale: "ar" as const, checkoutEnabled: true, contact: CONTACT_DEFAULT };
  const value = (passes: MembershipPass[], locale: "ar" | "en" = "ar") =>
    toPassViews(passes, { ...context, locale }).map((view) => view.value);

  it("الفرق عن سبع تذاكر يومية ونصيب اليوم، والبارزة تذكرة الأسبوع", () => {
    const views = toPassViews([DAY, WEEK], context);
    expect(views.map((view) => view.featured)).toEqual([false, true]);
    expect(views[0]?.value).toBeUndefined();
    expect(views[1]?.value).toEqual({
      savingText: "توفّر 578\u00a0⃁",
      againstText: "عن شراء 7\u00a0تذاكر\u00a0يومية",
      perDayText: "نحو 32.43\u00a0⃁ لليوم",
    });
    expect(value([DAY, WEEK], "en")[1]).toEqual({
      savingText: "Save ⃁\u00a0578",
      againstText: "compared with 7\u00a0day\u00a0passes",
      perDayText: "About ⃁\u00a032.43 a day",
    });
  });

  it("بالسعر المحصَّل مع عرض، وبلا «نحو» حين يقبل السعر القسمة", () => {
    const discount = {
      listPrice: WEEK.price,
      promotionName: { ar: "عرض", en: "Offer" },
      endsAt: null,
    };
    expect(value([DAY, { ...WEEK, price: money(21_000), discount }])[1]).toMatchObject({
      savingText: "توفّر 595\u00a0⃁",
      perDayText: "30\u00a0⃁ لليوم",
    });
  });

  it("بلا تذكرة يوم أو بلا توفير: لا سطر ولا إبراز", () => {
    for (const passes of [[WEEK], [DAY, { ...WEEK, price: money(80_500) }]]) {
      const views = toPassViews(passes, context);
      expect(views.every((view) => view.value === undefined && !view.featured)).toBe(true);
    }
  });

  it("المرافق بأيقوناتها، وغير المعروف بعلامة صح، والملخص لا يكررها", () => {
    const benefits = [
      { ar: "صالة الحديد", en: "Strength floor" },
      { ar: "المسبح", en: "Pool" },
      { ar: "مواقف", en: "Parking" },
    ];
    const listed = { ar: "يشمل صالة الحديد والمسبح ومواقف.", en: "Gym, pool and parking." };
    const views = toPassViews(
      [
        { ...DAY, benefits, summary: listed },
        { ...DAY, benefits, summary: { ar: "للرجال فقط", en: "Men only" } },
        { ...DAY, benefits: [], summary: listed },
      ],
      { ...context, locale: "en" },
    );
    expect(views[0]?.facilities).toEqual([
      { label: "Strength floor", icon: "dumbbell" },
      { label: "Pool", icon: "waves" },
      { label: "Parking", icon: "check" },
    ]);
    expect(views.map((view) => view.note)).toEqual([undefined, "Men only", listed.en]);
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

  it("على التذكرة مختصرة بالحكم نفسه، والعدد والتاريخ لا ينكسران", () => {
    expect(passCardValidityText(DAY, "en", LATE_EVENING)).toBe(
      "Until midnight on the day you buy it",
    );
    expect(passCardValidityText(WEEK, "en", LATE_EVENING)).toBe(
      "7\u00a0days, through 7\u00a0January\u00a02027",
    );
  });

  it.each(["on_first_visit", null] as const)("قاعدة %s: لا يُكتب آخر يوم", (startRule) => {
    for (const pass of [DAY, WEEK]) {
      expect(passCardValidityText({ ...pass, startRule }, "ar", LATE_EVENING)).toBeUndefined();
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
