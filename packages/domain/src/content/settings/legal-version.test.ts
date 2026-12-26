import { describe, expect, it } from "vitest";
import type { LegalSetting } from "./defs/pages";
import { legalTextContent, legalTextVersion, readLegalText } from "./legal-version";

/** تجزئة شفافة: النسخة هي الصيغة المعيارية نفسها، فالاختبار يرى ما يدخلها. */
const plain = (text: string): string => text;

const PAGE: LegalSetting = {
  published: true,
  reviewed: true,
  updatedOn: "2026-09-01",
  intro: { ar: "مقدمة", en: "Intro" },
  sections: [
    { heading: { ar: "الخدمة", en: "The service" }, body: { ar: "نص", en: "Text" } },
    { heading: { ar: "الدفع", en: "Payment" }, body: { ar: "نص آخر", en: "Other text" } },
  ],
};
const BASE = legalTextVersion(PAGE, plain);

describe("legalTextVersion", () => {
  it("النص نفسه نسخة واحدة، ودالة التجزئة تستلم الصيغة المعيارية", () => {
    expect(legalTextVersion({ ...PAGE }, plain)).toBe(BASE);
    expect(legalTextVersion(PAGE, (text) => `h(${String(text.length)})`)).toBe(
      `h(${String(BASE.length)})`,
    );
  });

  it("علما النشر والمراجعة لا يغيّران النسخة", () => {
    expect(legalTextVersion({ ...PAGE, published: false, reviewed: false }, plain)).toBe(BASE);
  });

  it.each<readonly [string, LegalSetting]>([
    ["تاريخ التحديث", { ...PAGE, updatedOn: "2026-10-01" }],
    ["المقدمة العربية", { ...PAGE, intro: { ...PAGE.intro, ar: "مقدمة أخرى" } }],
    ["المقدمة الإنجليزية", { ...PAGE, intro: { ...PAGE.intro, en: "Another intro" } }],
    [
      "نص قسم",
      {
        ...PAGE,
        sections: [
          { heading: { ar: "الخدمة", en: "The service" }, body: { ar: "نص معدَّل", en: "Text" } },
          ...PAGE.sections.slice(1),
        ],
      },
    ],
    ["ترتيب الأقسام", { ...PAGE, sections: [...PAGE.sections].reverse() }],
    ["حذف قسم", { ...PAGE, sections: PAGE.sections.slice(0, 1) }],
  ])("تغيّر %s ⇒ نسخة أخرى", (_name, page) => {
    expect(legalTextVersion(page, plain)).not.toBe(BASE);
  });

  it("نقل نص بين حقلين متجاورين لا يُنتج النسخة نفسها", () => {
    const moved: LegalSetting = {
      ...PAGE,
      intro: { ar: "", en: "مقدمةIntro" },
    };
    expect(legalTextVersion(moved, plain)).not.toBe(BASE);
  });
});

describe("النص المحفوظ مع العقد الموقّع", () => {
  it("يُقرأ كما كان بلغتيه وترتيبه، وبصمته بصمة النسخة", () => {
    const { updatedOn, intro, sections } = PAGE;
    expect(legalTextContent(PAGE)).toBe(BASE);
    expect(readLegalText(legalTextContent(PAGE))).toEqual({ updatedOn, intro, sections });
  });

  it.each(["", "{}", "null", "[]", '["2026-09-01",["أ"],[]]', '["2026-09-01",["أ","a"],[["ع"]]]'])(
    "صيغة أخرى لا تُقرأ: %s",
    (content) => {
      expect(readLegalText(content)).toBeNull();
    },
  );
});
