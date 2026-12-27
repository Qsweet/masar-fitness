import { money, type MembershipPlan } from "@masar/domain";
import { describe, expect, it } from "vitest";
import { CONTACT_DEFAULT } from "@/config/site-settings/club";
import { defaultDictionary } from "@/i18n/dictionaries";
import { freezeDays, initialPlanSlug, purchaseHref, toPlanViews } from "./plan-view";

function plan(overrides: Partial<MembershipPlan>): MembershipPlan {
  return {
    slug: "p",
    name: { ar: "باقة", en: "Plan" },
    tier: null,
    summary: { ar: "", en: "" },
    price: money(35000),
    paidMonths: 1,
    bonusMonths: 0,
    benefits: [{ ar: "المسبح", en: "Pool" }],
    ...overrides,
  };
}

const monthly = plan({ slug: "monthly", name: { ar: "شهري", en: "Monthly" } });
const annual = plan({
  slug: "annual",
  name: { ar: "سنوي", en: "Annual" },
  price: money(280000),
  paidMonths: 12,
  bonusMonths: 2,
});

describe("toPlanViews", () => {
  it("يحسب نصوص المدة والسعر والشهر على الخادم بالعربية", () => {
    const [, view] = toPlanViews([monthly, annual], "ar", false, CONTACT_DEFAULT);
    expect(view?.term).toBe("12 شهرًا");
    expect(view?.freezeText).toBe("تجميد حتى 60 يومًا");
    expect(view?.bonusText).toBe("+ شهران مجانًا");
    expect(view?.durationText).toBe("14 شهرًا، منها شهران مجانًا");
    expect(view?.price).toEqual({ amount: "2,800", unit: "⃁", unitName: "ريال سعودي" });
    expect(view?.monthlyText).toBe("نحو 200 ⃁ شهريًا");
    expect(view?.href).toBe("/memberships/annual");
    expect(view?.isBestValue).toBe(true);
  });

  it("اشتراك الشهر الواحد: «شهر واحد» بلا سطر شهري ولا أشهر مجانية، وتجميده 5 أيام", () => {
    const [view] = toPlanViews([monthly, annual], "ar", false, CONTACT_DEFAULT);
    expect(view?.term).toBe("شهر واحد");
    expect(view?.freezeText).toBe("تجميد حتى 5 أيام");
    expect(view?.monthlyText).toBeUndefined();
    expect(view?.bonusText).toBeUndefined();
    expect(view?.durationText).toBe("شهر");
    expect(view?.isBestValue).toBe(false);
  });

  it("الإنجليزية: المدة والمدة الكاملة بصيغتهما", () => {
    const [one, twelve] = toPlanViews([monthly, annual], "en", false, CONTACT_DEFAULT);
    expect(one?.term).toBe("1 month");
    expect(twelve?.freezeText).toBe("Freeze up to 60 days");
    expect(twelve?.durationText).toBe("14 months, including 2 months free");
    expect(twelve?.monthlyText).toBe("About ⃁\u00a0200 a month");
  });

  it("المزايا المشتركة تُحسب من الاشتراكات المعروضة: متطابقة ⇒ اختصار، مختلفة أو اشتراك وحيد ⇒ القائمة", () => {
    expect(
      toPlanViews([monthly, annual], "ar", false, CONTACT_DEFAULT).map(
        (view) => view.benefitsShared,
      ),
    ).toEqual([true, true]);
    const fewer = plan({ slug: "basic", benefits: [] });
    expect(
      toPlanViews([fewer, annual], "ar", false, CONTACT_DEFAULT).map((view) => view.benefitsShared),
    ).toEqual([false, false]);
    expect(toPlanViews([annual], "ar", false, CONTACT_DEFAULT)[0]?.benefitsShared).toBe(false);
  });

  it("سطر الدفعات الأربع: بالهللة، وللمفعَّل من المزوّدين، وغائب والشراء مغلق", () => {
    const both = { tabby: true, tamara: true };
    const divisible = plan({ slug: "a", price: money(69_900), paidMonths: 6 });
    const uneven = plan({ slug: "b", price: money(69_990), paidMonths: 12 });
    const text = (
      target: MembershipPlan,
      checkout: boolean,
      providers?: { tabby: boolean; tamara: boolean },
      locale: "ar" | "en" = "ar",
    ) => toPlanViews([target], locale, checkout, CONTACT_DEFAULT, providers)[0]?.installmentText;
    // 699 ÷ 4 = 174.75 تمامًا: أربع دفعات مجموعها السعر، لا 175 × 4 = 700
    expect(text(divisible, true, both)).toBe("أو 4 دفعات × 174.75 ⃁ عبر تابي أو تمارا");
    expect(text(divisible, true, { tabby: false, tamara: true })).toBe(
      "أو 4 دفعات × 174.75 ⃁ عبر تمارا",
    );
    expect(text(divisible, true, both, "en")).toBe(
      "Or 4 payments of ⃁\u00a0174.75 with Tabby or Tamara",
    );
    // لا يقبل القسمة: أعلى هللة، ويُكتب «نحو»
    expect(text(uneven, true, both)).toBe("أو 4 دفعات، كل دفعة نحو 174.98 ⃁ عبر تابي أو تمارا");
    expect(text(divisible, false, both)).toBeUndefined();
    // «التقسيط على ٦ و١٢ فقط» (القرار 198)
    expect(text({ ...divisible, paidMonths: 3 }, true, both)).toBeUndefined();
    expect(text(divisible, true)).toBeUndefined();
    expect(text(divisible, true, { tabby: false, tamara: false })).toBeUndefined();
  });

  it("والشراء الإلكتروني مغلق: زر الشراء واتساب برسالة تسمّي الاشتراك بلغة الزائر", () => {
    const [, view] = toPlanViews([monthly, annual], "en", false, CONTACT_DEFAULT);
    expect(view?.purchase).toEqual({ kind: "whatsapp", href: view?.whatsappHref });
    const url = new URL(view?.whatsappHref ?? "");
    expect(url.hostname).toBe("wa.me");
    expect(url.searchParams.get("text")).toContain("“Annual”");
    expect(view?.href).toBe("/en/memberships/annual");
    expect(view?.benefits).toEqual(["Pool"]);
  });

  it("والشراء الإلكتروني مفتوح: زر الشراء يضيف إلى السلة، وواتساب يبقى بديلًا", () => {
    const [, view] = toPlanViews([monthly, annual], "ar", true, CONTACT_DEFAULT);
    expect(view?.purchase).toEqual({ kind: "cart", slug: "annual", locale: "ar" });
    expect(new URL(view?.whatsappHref ?? "").hostname).toBe("wa.me");
  });

  it("لا «أوفر شهريًا» حين يُعرض اشتراك واحد فقط", () => {
    expect(toPlanViews([annual], "ar", false, CONTACT_DEFAULT)[0]?.isBestValue).toBe(false);
  });
});

describe("purchaseHref", () => {
  it("مغلق ⇐ واتساب خارجي، مفتوح ⇐ سلة بالاشتراك ولغة الزائر", () => {
    const en = {
      locale: "en",
      dictionary: defaultDictionary("en"),
      contact: CONTACT_DEFAULT,
    } as const;
    const off = purchaseHref(annual, en, false);
    expect(off.kind === "whatsapp" && new URL(off.href).hostname).toBe("wa.me");
    expect(purchaseHref(annual, en, true)).toEqual({
      kind: "cart",
      slug: "annual",
      locale: "en",
    });
  });
});

describe("initialPlanSlug", () => {
  const views = toPlanViews([monthly, annual], "ar", false, CONTACT_DEFAULT);

  it("الأوفر أولًا، ولا شيء بلا اشتراكات", () => {
    expect(initialPlanSlug(views)).toBe("annual");
    expect(initialPlanSlug([])).toBeUndefined();
  });

  it("بلا أوفر يُختار الأول", () => {
    expect(initialPlanSlug(toPlanViews([monthly], "ar", false, CONTACT_DEFAULT))).toBe("monthly");
  });
});

describe("freezeDays", () => {
  it("5 أيام لكل شهر مدفوع، والأشهر المجانية لا تُحتسب (كما في شروط النادي الحالية)", () => {
    expect([3, 6, 12].map(freezeDays)).toEqual([15, 30, 60]);
  });
});

describe("اسم الفئة من القاعدة", () => {
  const tiered = plan({ slug: "tiered", tier: { ar: "رحلة الأبطال", en: "Champions' Journey" } });

  it("يُعرض بلغة الصفحة، وغائب لباقة بلا اسم فئة", () => {
    expect(toPlanViews([tiered], "ar", false, CONTACT_DEFAULT)[0]?.tier).toBe("رحلة الأبطال");
    expect(toPlanViews([tiered], "en", false, CONTACT_DEFAULT)[0]?.tier).toBe("Champions' Journey");
    expect(toPlanViews([monthly], "ar", false, CONTACT_DEFAULT)[0]?.tier).toBeUndefined();
  });
});

describe("شريط الأشهر والمقارنة الشهرية", () => {
  const quarter = plan({
    slug: "quarter",
    tier: { ar: "انطلاقة الأبطال", en: "Champions' Start" },
    price: money(69_900),
    paidMonths: 3,
    bonusMonths: 1,
  });
  const year = plan({ slug: "year", price: money(149_900), paidMonths: 12, bonusMonths: 2 });

  it("المقارنة بالأقصر مدة باسم فئته وبالتقريب المعروض نفسه، ولا سطر للمرجع نفسه", () => {
    const [short, long] = toPlanViews([quarter, year], "ar", false, CONTACT_DEFAULT);
    expect(long?.savingsText).toBe(
      "ما يعادل نحو 107\u00a0⃁ شهريًا بدل 175\u00a0⃁ في انطلاقة الأبطال",
    );
    expect(short?.savingsText).toBeUndefined();
    const [, en] = toPlanViews([quarter, year], "en", false, CONTACT_DEFAULT);
    expect(en?.savingsText).toBe(
      "Works out at about ⃁\u00a0107 a month instead of ⃁\u00a0175 on Champions' Start",
    );
  });

  it("بلا اسم فئة يُسمّى المرجع باسمه، واشتراك وحيد بلا مقارنة", () => {
    const [, view] = toPlanViews([monthly, annual], "ar", false, CONTACT_DEFAULT);
    expect(view?.savingsText).toBe("ما يعادل نحو 200\u00a0⃁ شهريًا بدل 350\u00a0⃁ في شهري");
    expect(toPlanViews([year], "ar", false, CONTACT_DEFAULT)[0]?.savingsText).toBeUndefined();
  });

  it("الشريط من الكتالوج، ولا شريط لشهر واحد", () => {
    const [one, twelve] = toPlanViews([monthly, year], "ar", false, CONTACT_DEFAULT);
    expect(twelve?.strip).toEqual({ paid: 12, free: 2 });
    expect(one?.strip).toBeUndefined();
  });
});
