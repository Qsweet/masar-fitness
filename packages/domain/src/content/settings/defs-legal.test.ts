import { describe, expect, it } from "vitest";
import { SETTINGS } from "./registry";

const reasons = (issues: readonly { field: string; reason: string }[]) =>
  issues.map((issue) => `${issue.field}:${issue.reason}`);

describe("سعة الصفحة القانونية", () => {
  const legalOf = (count: number, ar: string, en = "") => ({
    published: true,
    reviewed: true,
    updatedOn: "2026-12-26",
    intro: { ar: "", en: "" },
    sections: Array.from({ length: count }, (_, index) => ({
      heading: { ar: `القسم ${String(index + 1)}`, en: "" },
      body: { ar, en },
    })),
  });
  const context = { knownPaths: new Set<string>() };
  const check = (value: ReturnType<typeof legalOf>) => {
    const checked = SETTINGS["legal.yallaTerms"].validate(value, context);
    return checked.ok ? [] : reasons(checked.error);
  };

  it("أحد عشر قسمًا بعدة فقرات طويلة تُحفظ وتُقرأ كما هي", () => {
    const body = Array.from({ length: 6 }, () => "كلمة ".repeat(130).trim()).join("\n");
    expect(body.length).toBeGreaterThan(3800);
    expect(check(legalOf(11, body))).toEqual([]);
    expect(SETTINGS["legal.yallaTerms"].read(legalOf(11, body))?.sections[10]?.body.ar).toBe(body);
    expect(check(legalOf(1, "ك".repeat(4001)))).toEqual(["sections.0.body.ar:content.too_long"]);
  });

  it("ما يفوق سعة القاعدة خطأ واضح قبل الكتابة، وما يُقبل يسعه القيد (262144 بايتًا)", () => {
    const full = "ك".repeat(4000);
    expect(check(legalOf(30, full, "e".repeat(4000)))).toEqual([
      "sections:settings.legal_too_large",
    ]);
    // أسوأ حالة مقبولة: محرف من ثلاثة بايتات، وأسطر كثيرة، وثلاثون قسمًا
    const widest = legalOf(19, "–".repeat(4000));
    expect(check(widest)).toEqual([]);
    expect(encodeURIComponent(JSON.stringify(widest)).replace(/%../gu, "x").length).toBeLessThan(
      262_144,
    );
  });
});
