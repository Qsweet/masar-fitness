import { describe, expect, it } from "vitest";
import { fromForm, toForm } from "./form";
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

describe("لصق النص القانوني من Word", () => {
  const context = { knownPaths: new Set<string>() };
  const pageOf = (body: string, heading = "القسم 1", intro = "") => ({
    published: true,
    reviewed: true,
    updatedOn: "2026-12-26",
    intro: { ar: intro, en: "" },
    sections: [{ heading: { ar: heading, en: "" }, body: { ar: body, en: "Text" } }],
  });
  const LEGAL_IDS = [
    "legal.terms",
    "legal.returns",
    "legal.yallaTerms",
    "legal.yallaReturns",
    "legal.contract",
    "legal.installments",
    "legal.yallaContract",
  ] as const;

  it.each(LEGAL_IDS)("%s: يحوّل الأرقام والمسافات والأسطر، والمحفوظ هو المعروض", (id) => {
    const pasted = pageOf(
      "١-\tمدة\u00a0الاشتراك ۳۰ يومًا.\r\n\r\n٢-\u00a0 \u200b السعر ٢٥٠ ريالًا.\vسطر\u200f يدوي\rآخر\u202fسطر ",
      "القسم\u00a0٢\u200b",
      "\ufeffمقدمة\t١",
    );
    const saved = SETTINGS[id].validate(pasted, context);
    if (!saved.ok) {
      throw new Error(JSON.stringify(saved.error));
    }
    expect(saved.value.sections[0]?.body.ar).toBe(
      "1- مدة الاشتراك 30 يومًا.\n2- السعر 250 ريالًا.\nسطر يدوي\nآخر سطر",
    );
    expect(saved.value.sections[0]?.heading.ar).toBe("القسم 2");
    expect(saved.value.intro.ar).toBe("مقدمة 1");
    // ما يقرؤه الموقع، وما يعيده النموذج، وما يحفظه حفظ ثانٍ: النص نفسه
    expect(SETTINGS[id].read(saved.value)).toEqual(saved.value);
    const form = toForm(SETTINGS[id].shape, saved.value);
    expect(form["sections.0.body.ar"]).toBe(saved.value.sections[0]?.body.ar);
    const again = SETTINGS[id].validate(fromForm(SETTINGS[id].shape, form), context);
    expect(again.ok && again.value).toEqual(saved.value);
  });

  it.each(["<", ">", "{", "}"])("يرفض %s باسمه ومقتطف حوله", (mark) => {
    const checked = SETTINGS["legal.yallaTerms"].validate(pageOf(`نص ${mark} نص`), context);
    expect(checked.ok ? [] : checked.error).toEqual([
      { field: "sections.0.body.ar", reason: "settings.markup", detail: `${mark}|نص ${mark} نص` },
    ]);
  });

  it("قراءة نص منشور لا تحوّله، فلا تتغير بصمة ما وافق عليه المشتري", () => {
    const stored = pageOf("مدة\u00a0الاشتراك ٣٠ يومًا");
    expect(SETTINGS["legal.terms"].read(stored)?.sections[0]?.body.ar).toBe(
      stored.sections[0]?.body.ar,
    );
  });

  it("بقية الإعدادات على حالها: ترفض الأرقام الهندية", () => {
    const value = { parking: { ar: "٣ مواقف", en: "" }, arrival: { ar: "", en: "" } };
    const checked = SETTINGS["page.location"].validate(value, context);
    expect(checked.ok ? [] : reasons(checked.error)).toEqual(["parking.ar:content.copy_lint"]);
  });
});
