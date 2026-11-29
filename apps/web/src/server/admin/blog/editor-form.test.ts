import { describe, expect, it } from "vitest";
import type { ArticleDoc } from "@/content/blog/schema";
import { legacyAsArticles } from "@/test/legacy-articles";
import { docLocales, docMediaIds, editorValues, parseEditor } from "./editor-form";

/** نموذج المحرر: حفظ بلا تعديل يعيد النسخة نفسها، واللغة الأخرى لا تُمس، والإنجليزية المتروكة تُحذف. */
const CHOICES = { authorIds: new Set(["p1"]) };

function docOf(index: number): ArticleDoc {
  const article = legacyAsArticles()[index];
  const strip = (locale: "ar" | "en") => {
    const translation = article?.translations[locale];
    if (translation === undefined) {
      return undefined;
    }
    return Object.fromEntries(Object.entries(translation).filter(([key]) => key !== "sources"));
  };
  return { translations: { ar: strip("ar"), en: strip("en") } } as ArticleDoc;
}

function values(doc: ArticleDoc, locale: "ar" | "en") {
  return editorValues({ id: "a", lockToken: "1", topic: "training", authorId: null, doc, locale });
}

describe("نموذج المحرر", () => {
  it.each([0, 1, 2])("المقال المنقول %i يعود من نموذجه كما هو باللغتين", (index) => {
    const doc = docOf(index);
    for (const locale of ["ar", "en"] as const) {
      expect(parseEditor(values(doc, locale), doc, CHOICES)).toEqual({
        ok: true,
        value: { topic: "training", authorId: null, doc },
      });
    }
  });

  it("تعديل العربية لا يمس الإنجليزية", () => {
    const doc = docOf(1);
    const edited = { ...values(doc, "ar"), title: "عنوان جديد" };
    const result = parseEditor(edited, doc, CHOICES);
    expect(result.ok && result.value.doc.translations.ar?.title).toBe("عنوان جديد");
    expect(result.ok && result.value.doc.translations.en).toEqual(doc.translations.en);
  });

  it("الإنجليزية المتروكة كلها تحذف الترجمة الإنجليزية", () => {
    const doc = docOf(0);
    const cleared = { locale: "en", topic: "training", authorId: "", count: "0" };
    const result = parseEditor(cleared, doc, CHOICES);
    expect(result.ok && docLocales(result.value.doc)).toEqual(["ar"]);
  });

  it("العنوان والوصف إلزاميان، والمؤلف من الأشخاص المؤلفين، والغلاف بنصه البديل", () => {
    const doc = docOf(0);
    const bad = {
      ...values(doc, "ar"),
      title: " ",
      description: "و".repeat(156),
      authorId: "someone",
      coverId: "018f4e2a-0000-7000-8000-000000000001",
    };
    const result = parseEditor(bad, doc, CHOICES);
    expect(result.ok ? [] : result.issues).toEqual([
      { field: "authorId", reason: "blog.author_invalid" },
      { field: "title", reason: "blog.editor.required" },
      { field: "description", reason: "blog.editor.too_long" },
      { field: "coverAlt", reason: "blog.editor.required" },
    ]);
  });

  it("صور النسخة: الغلاف وكتل الصور بلا تكرار", () => {
    const id = "018f4e2a-0000-7000-8000-000000000001";
    const doc = docOf(0);
    const ar = doc.translations.ar;
    const withImages = {
      translations: {
        ar: ar && {
          ...ar,
          cover: { assetId: id, alt: "غلاف" },
          sections: [
            { id: "s", heading: "س؟", blocks: [{ type: "image", assetId: id, alt: "ص" }] },
          ],
        },
      },
    } as ArticleDoc;
    expect(docMediaIds(withImages)).toEqual([id]);
  });
});
