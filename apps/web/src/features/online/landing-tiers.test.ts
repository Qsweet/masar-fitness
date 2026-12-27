import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { daysText } from "@/i18n/dictionaries/online-days-ar";
import { landingPricing as t } from "@/i18n/dictionaries/online-landing-ar";
import { DEFAULT_YALLA_CMS } from "@/server/online/cms";
import { tierHighlight, type LandingTierOffer } from "./landing-tiers";
import { PricingTiersSection } from "./landing-v6-pricing";

vi.mock("server-only", () => ({}));

const pricing = DEFAULT_YALLA_CMS.pricing;
const cost = (slug: string, accessDays: number, payableMinor: number) => ({
  slug,
  accessDays,
  payableMinor,
});
const TIERS = [
  cost("week", 7, 19_900),
  cost("month", 30, 49_900),
  cost("quarter", 90, 129_900),
  cost("half", 180, 229_900),
  cost("year", 365, 399_900),
];
const highlight = (tiers: typeof TIERS, sharedContent: boolean, cmsBadge = pricing.popularBadge) =>
  tierHighlight({ tiers, sharedContent, cmsBadge, defaultBadge: pricing.popularBadge });

const offer = (slug: string, accessDays: number): LandingTierOffer => ({
  slug,
  accessDays,
  name: slug,
  summary: `ملخص ${slug}`,
  priceLabel: "199 ر.س",
  perDayLabel: "28.43 ر.س",
  wasPriceLabel: null,
  offerHref: `/online/program/${slug}`,
});

const render = (sharedContent: boolean, gender: "male" | "female" = "male") =>
  renderToStaticMarkup(
    createElement(PricingTiersSection, {
      catalogTiers: TIERS.map((tier) => offer(tier.slug, tier.accessDays)),
      sharedContent,
      highlight: highlight(TIERS, sharedContent),
      preview: false,
      gender,
      goal: "muscle",
      cmsPricing: pricing,
    }),
  );

describe("البطاقة البارزة", () => {
  it("المحتوى واحد: أقل تكلفة لليوم من المحصَّل، والعرض يغيّرها", () => {
    expect(highlight(TIERS, true)).toEqual({ slug: "year", badge: t.bestValue });
    const promoted = [...TIERS.slice(0, 4), cost("year", 365, 900_000)];
    expect(highlight(promoted, true)?.slug).toBe("half");
  });

  it("تساوي التكلفة أو مدة واحدة: لا أفضل", () => {
    expect(highlight([cost("a", 10, 1000), cost("b", 20, 2000)], true)).toBeNull();
    expect(highlight(TIERS.slice(0, 1), true)).toBeNull();
    expect(highlight(TIERS.slice(0, 1), false)).toBeNull();
  });

  it("المحتوى مختلف: الوسطى كما كانت، والشارة لنص كتبه المالك لا للنص المبدئي", () => {
    const tiers = TIERS.slice(0, 3);
    expect(highlight(tiers, false)).toEqual({ slug: "month", badge: null });
    expect(highlight(tiers, false, "اختيار مدربينا")?.badge).toBe("اختيار مدربينا");
    expect(highlight(tiers.slice(0, 2), false)?.slug).toBe("week");
  });
});

describe("بطاقات المدد", () => {
  it("محتوى واحد: كل ميزة مرة واحدة، والمدة بصيغتها، ولا شارة طلب", () => {
    const html = render(true);
    for (const feature of pricing.tier2Features) {
      expect(html.split(feature)).toHaveLength(2);
    }
    for (const feature of [...pricing.tier1Features, ...pricing.tier3Features]) {
      expect(html).not.toContain(feature);
    }
    expect(html.match(/<article/gu)).toHaveLength(TIERS.length);
    expect(html).toContain("<p>7 أيام</p>");
    expect(html).toContain("<p>365 يومًا</p>");
    expect(html).not.toContain(pricing.popularBadge);
    expect(html.split(t.bestValue)).toHaveLength(2);
  });

  it("محتوى مختلف: مزايا كل باقة في بطاقتها كما كانت", () => {
    const html = render(false);
    expect(html).toContain(pricing.tier1Features[0]);
    expect(html).toContain(pricing.tier3Features[0]);
    expect(html).toContain("ملخص week");
    expect(html).not.toContain(t.sharedTitle);
  });

  it("صيغة المخاطبة للنساء في كل الأزرار", () => {
    const html = render(true, "female");
    expect(html).toContain(t.subscribe.female);
    expect(html).not.toContain(t.subscribe.male);
    expect(html).not.toContain(t.start.male);
  });
});

it("عدد الأيام مع كلمته", () => {
  expect([1, 7, 10, 30, 365].map(daysText)).toEqual([
    "يوم واحد",
    "7 أيام",
    "10 أيام",
    "30 يومًا",
    "365 يومًا",
  ]);
});
