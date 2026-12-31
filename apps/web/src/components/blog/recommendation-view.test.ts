import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CONTACT_DEFAULT } from "@/config/site-settings/club";
import { ONLINE_PATH } from "@/config/routes";
import { defaultDictionary } from "@/i18n/dictionaries";
import { testPlan } from "@/test/plan-fixtures";
import { MembershipRecommendation } from "./membership-recommendation";
import { Recommendation } from "./recommendation";

const catalog = vi.hoisted(() => ({
  plans: vi.fn(),
  CatalogUnavailableError: class extends Error {},
}));

vi.mock("@/server/catalog", () => ({
  getMembershipPlans: catalog.plans,
  CatalogUnavailableError: catalog.CatalogUnavailableError,
}));
vi.mock("@/server/installments", () => ({ directInstallments: () => Promise.resolve(null) }));
vi.mock("@/server/content/site-content", () => ({
  getSiteContent: () => Promise.resolve({ settings: { "club.contact": CONTACT_DEFAULT } }),
}));

const dictionary = defaultDictionary("ar");
const { blog } = dictionary;
const THREE = testPlan({
  slug: "three-months",
  name: { ar: "ثلاثة أشهر", en: "Three months" },
  paidMonths: 3,
  bonusMonths: 0,
});
const YEAR = testPlan();

async function membership(planSlug?: string): Promise<string> {
  return renderToStaticMarkup(
    await MembershipRecommendation({ locale: "ar", dictionary, planSlug }),
  );
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("بطاقة الاشتراك في المقال", () => {
  it("باقة مربوطة ومعروضة للبيع: اسمها ورابط صفحتها", async () => {
    catalog.plans.mockResolvedValue([THREE, YEAR]);
    const html = await membership("three-months");
    expect(html).toContain("ثلاثة أشهر");
    expect(html).toContain('href="/memberships/three-months"');
    expect(html).toContain(blog.recommendationPlanAction);
  });

  it("بلا باقة، أو بباقة لم تعد معروضة: الأوفر شهريًا ورابط المقارنة", async () => {
    catalog.plans.mockResolvedValue([THREE, YEAR]);
    for (const slug of [undefined, "retired-plan"]) {
      const html = await membership(slug);
      expect(html).toContain(YEAR.name.ar);
      expect(html).toContain('href="/memberships"');
      expect(html).toContain(blog.recommendationAction);
    }
  });

  it("لا باقات، أو الكتالوج متعذر: لا بطاقة", async () => {
    catalog.plans.mockResolvedValue([]);
    expect(await membership()).toBe("");
    catalog.plans.mockRejectedValue(new catalog.CatalogUnavailableError());
    expect(await membership()).toBe("");
  });
});

describe("بطاقة يلا ستارت في المقال", () => {
  const render = () =>
    renderToStaticMarkup(
      createElement(Recommendation, { locale: "ar", dictionary, target: { kind: "online" } }),
    );

  it("المنصة مفتوحة وظاهرة: رابط صفحتها، ومخفية أو مغلقة: لا شيء", () => {
    vi.stubEnv("ONLINE_PREVIEW", "no");
    vi.stubEnv("ONLINE_ENABLED", "yes");
    vi.stubEnv("ONLINE_CLUB_LINKS", "yes");
    expect(render()).toContain(`href="${ONLINE_PATH}"`);
    vi.stubEnv("ONLINE_CLUB_LINKS", "");
    expect(render()).toBe("");
    vi.stubEnv("ONLINE_CLUB_LINKS", "yes");
    vi.stubEnv("ONLINE_ENABLED", "no");
    expect(render()).toBe("");
  });
});
