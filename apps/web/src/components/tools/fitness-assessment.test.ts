import { computeFitnessAssessment } from "@masar/domain";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { defaultDictionary } from "@/i18n/dictionaries";
import { AssessmentVisual, FitnessAssessment } from "./fitness-assessment";

/** لوحة التقييم لا تعرض نتيجة قبل أن يحسب الزائر: القيم شرطات، ثم تظهر نتيجته في التخطيط نفسه. */
// الصورة مستوردة بلا أبعاد خارج بناء Next، ولا شأن لها بالقيم
vi.mock("next/image", () => ({ default: () => null }));

const LOCALES = ["ar", "en"] as const;
const VALUE = /<strong[^>]*>([^<]*)<\/strong>/gu;

function values(html: string): string[] {
  return Array.from(html.matchAll(VALUE), (match) => match[1] ?? "");
}

describe.each(LOCALES)("لوحة التقييم (%s)", (locale) => {
  const dictionary = defaultDictionary(locale);
  const copy = dictionary.fitnessAi;

  it("أول عرض للقسم: بلا نسبة ولا مؤشر كتلة ولا مستوى", () => {
    const html = renderToStaticMarkup(
      createElement(FitnessAssessment, { copy: dictionary.fitnessAi, plansHref: "/memberships" }),
    );
    expect(html).toContain('data-result="empty"');
    expect(values(html)).toEqual(["—", "—", "—"]);
    expect(html).not.toMatch(/\d+%/u);
    for (const level of Object.values(copy.levels)) {
      expect(html).not.toContain(level);
    }
  });

  it("بعد الحساب: القيم الثلاث في المواضع نفسها", () => {
    const result = computeFitnessAssessment({
      ...{ age: 30, weightKg: 80, heightCm: 175, goal: "weight_loss" },
    });
    const html = renderToStaticMarkup(createElement(AssessmentVisual, { copy, result }));
    expect(html).toContain('data-result="ready"');
    // النتيجة تُعلَن كاملة عند كل حساب، لا القيمة التي تغيّرت وحدها
    expect(html).toContain('aria-live="polite" aria-atomic="true"');
    expect(values(html)).toEqual([
      `${String(result.fitnessIndex)}%`,
      String(result.bmi),
      copy.levels[result.level],
    ]);
  });
});
