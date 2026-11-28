import { money } from "@masar/domain";
import { describe, expect, it } from "vitest";
import { TEXT_LIMITS, textLength } from "@masar/domain";
import { testPlan } from "@/test/plan-fixtures";
import { planMetadataText } from "./plan-metadata";

describe("planMetadataText", () => {
  it("العنوان والوصف من اسم الباقة ومدتها وسعرها الإجمالي بتنسيق الصفحة", () => {
    const text = planMetadataText(testPlan(), "ar", "نادي الاختبار");
    expect(text.title).toBe("اشتراك 12 شهرًا + شهران مجانًا");
    expect(text.description).toContain("14 شهرًا، منها شهران مجانًا");
    expect(text.description).toContain("1,499\u00a0ر.س");
    expect(text.description).not.toMatch(/\{\w+\}/u);
    expect(text.description).toContain("في نادي الاختبار ببريدة");
  });

  it("الإنجليزية بلغتها", () => {
    const text = planMetadataText(testPlan(), "en", "Test Club");
    expect(text.title).toBe("12 months + 2 free membership");
    expect(text.description).toContain("1,499\u00a0SAR");
  });

  it("لكل باقة وصف وعنوان مختلفان", () => {
    const year = planMetadataText(testPlan(), "ar", "نادي الاختبار");
    const month = planMetadataText(
      testPlan({
        slug: "one-month",
        name: { ar: "شهر واحد", en: "One month" },
        price: money(35_000),
        paidMonths: 1,
        bonusMonths: 0,
      }),
      "ar",
      "نادي الاختبار",
    );
    expect(month.title).not.toBe(year.title);
    expect(month.description).not.toBe(year.description);
  });

  it("الوصف ضمن حد وصف البحث حتى لاسم باقة طويل", () => {
    for (const locale of ["ar", "en"] as const) {
      const { description } = planMetadataText(testPlan(), locale, "Test Club");
      expect(textLength(description)).toBeLessThanOrEqual(TEXT_LIMITS.metaDescription);
    }
  });
});
