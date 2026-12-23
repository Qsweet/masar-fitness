import { describe, expect, it } from "vitest";
import { LOCALES } from "@/i18n/locales";
import { launchAsArticles, legacyAsArticles } from "@/test/legacy-articles";
import { blockName, sectionsToFields } from "./block-fields";
import { applyBlockOp, fieldsToSections } from "./block-sections";
import { segmentsToText, textToSegments } from "./segments";

/** محرر الكتل (القرار 121): المقال يعود من حقوله كما كان حرفًا بحرف، والعمليات البنيوية على الحقول. */
describe("الفقرة بروابطها", () => {
  it("النص والروابط ذهابًا وإيابًا بمسافاتها", () => {
    const text = "انظر [الاشتراكات](/memberships) قبل [الدليل](https://example.org/a?b=1).";
    const segments = textToSegments(text);
    expect(segments).toEqual([
      { type: "text", text: "انظر " },
      { type: "link", text: "الاشتراكات", href: "/memberships" },
      { type: "text", text: " قبل " },
      { type: "link", text: "الدليل", href: "https://example.org/a?b=1" },
      { type: "text", text: "." },
    ]);
    expect(segmentsToText(segments)).toBe(text);
  });

  it("الإحالة [1] بلا قوسين بعدها نص لا رابط، والوسم نص", () => {
    expect(textToSegments("كما في المرجع [1] <b>")).toEqual([
      { type: "text", text: "كما في المرجع [1] <b>" },
    ]);
  });
});

describe("المقالات المستوردة تعود من حقول المحرر كما هي", () => {
  for (const article of [...legacyAsArticles(), ...launchAsArticles()]) {
    for (const locale of LOCALES.filter((item) => article.translations[item] !== undefined)) {
      it(`${article.slug} [${locale}]`, () => {
        const sections = article.translations[locale]?.sections ?? [];
        const result = fieldsToSections(sectionsToFields(sections));
        expect(result).toEqual({ ok: true, sections });
      });
    }
  }
});

describe("أخطاء الكتل بحقولها", () => {
  it("كتلة قبل أي عنوان، وقسم بلا محتوى، ومرساة مكررة", () => {
    const values = {
      count: "4",
      [blockName(0, "kind")]: "paragraph",
      [blockName(0, "text")]: "نص",
      [blockName(1, "kind")]: "heading",
      [blockName(1, "text")]: "سؤال؟",
      [blockName(1, "extra")]: "same",
      [blockName(2, "kind")]: "heading",
      [blockName(2, "text")]: "سؤال آخر؟",
      [blockName(2, "extra")]: "same",
      [blockName(3, "kind")]: "list",
      [blockName(3, "text")]: "",
    };
    const result = fieldsToSections(values);
    expect(result.ok ? [] : result.issues).toEqual([
      { field: "b.0.text", reason: "blog.editor.heading_first" },
      { field: "b.2.extra", reason: "blog.editor.anchor_invalid" },
      { field: "b.3.text", reason: "blog.editor.block_invalid" },
      { field: "b.1.text", reason: "blog.editor.empty_section" },
    ]);
  });

  it("رابط javascript: وجدول بصفوف ناقصة مرفوضان", () => {
    const values = {
      count: "3",
      [blockName(0, "kind")]: "heading",
      [blockName(0, "text")]: "س؟",
      [blockName(0, "extra")]: "s",
      [blockName(1, "kind")]: "paragraph",
      [blockName(1, "text")]: "[اضغط](javascript:void)",
      [blockName(2, "kind")]: "table",
      [blockName(2, "text")]: "أ | ب\nج",
    };
    const result = fieldsToSections(values);
    expect(result.ok ? [] : result.issues).toEqual([
      { field: "b.1.text", reason: "blog.editor.block_invalid" },
      { field: "b.2.text", reason: "blog.editor.table_shape" },
    ]);
  });
});

describe("العمليات البنيوية", () => {
  const base = sectionsToFields([
    { id: "a", heading: "أ؟", blocks: [{ type: "list", items: ["1"] }] },
  ]);

  it("الإضافة في النهاية بمرساة فريدة للعنوان الجديد", () => {
    const added = applyBlockOp(applyBlockOp(base, "add:heading"), "add:faq");
    expect(added.count).toBe("4");
    expect(added[blockName(2, "kind")]).toBe("heading");
    expect(added[blockName(2, "extra")]).toBe("section-3");
    expect(added[blockName(3, "kind")]).toBe("faq");
  });

  it("النقل والحذف، وما خرج عن الحدود لا يغيّر شيئًا", () => {
    const moved = applyBlockOp(base, "up:1");
    expect([moved[blockName(0, "kind")], moved[blockName(1, "kind")]]).toEqual(["list", "heading"]);
    const removed = applyBlockOp(base, "remove:0");
    expect(removed.count).toBe("1");
    expect(removed[blockName(0, "kind")]).toBe("list");
    expect(removed[blockName(1, "kind")]).toBeUndefined();
    expect(applyBlockOp(base, "down:1")).toEqual(base);
    expect(applyBlockOp(base, "remove:9")).toEqual(base);
    expect(applyBlockOp(base, "add:script")).toEqual(base);
  });
});
