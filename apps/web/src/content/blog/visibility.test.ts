import { describe, expect, it } from "vitest";
import { article, draft, translation } from "@/test/blog-fixtures";
import { readingMinutes, countWords } from "./reading-time";
import {
  alternatePathFor,
  articleLocales,
  articlesInLocale,
  localesWithArticles,
  programGuides,
  relatedArticles,
  visibleArticles,
} from "./visibility";

const published = article({ slug: "published" });
const pending = draft({ slug: "pending" });

describe("قاعدة الظهور", () => {
  it("الإنتاج (قابل للفهرسة): المنشور فقط", () => {
    expect(visibleArticles([published, pending], true).map((a) => a.slug)).toEqual(["published"]);
  });

  it("المعاينة: المنشور والمسودات", () => {
    expect(visibleArticles([published, pending], false).map((a) => a.slug)).toEqual([
      "published",
      "pending",
    ]);
  });

  it("لا مقال ظاهر ⇒ لا لغة للمدونة (فلا رابط ولا صفحة)", () => {
    expect(localesWithArticles(visibleArticles([pending], true), ["ar", "en"])).toEqual([]);
    expect(localesWithArticles([published], ["ar", "en"])).toEqual(["ar"]);
  });

  it("لغات المقال هي ترجماته الموجودة فقط", () => {
    expect(articleLocales(published, ["ar", "en"])).toEqual(["ar"]);
    const both = article({ translations: { ar: translation(), en: translation() } });
    expect(articleLocales(both, ["ar", "en"])).toEqual(["ar", "en"]);
  });

  it("المقالات بلغة القارئ، الأحدث تحديثًا أولًا", () => {
    const older = article({ slug: "older", updatedAt: "2026-11-02" });
    const newer = article({ slug: "newer", updatedAt: "2026-11-20" });
    expect(articlesInLocale([older, newer], "ar").map((a) => a.slug)).toEqual(["newer", "older"]);
    expect(articlesInLocale([older, newer], "en")).toEqual([]);
  });

  it("ذات الصلة: الموضوع نفسه بلا المقال الحالي، ثلاثة على الأكثر", () => {
    const others = ["a", "b", "c", "d"].map((slug) => article({ slug }));
    const otherTopic = article({ slug: "e", topic: "nutrition" });
    const related = relatedArticles(published, [published, ...others, otherTopic], "ar");
    expect(related).toHaveLength(3);
    expect(related.map((a) => a.slug)).not.toContain("published");
    expect(related.map((a) => a.slug)).not.toContain("e");
  });

  it("ذات الصلة: لا مقال في موضوع من أكثر من أربعة يبقى بلا رابط إليه", () => {
    const topic = ["a", "b", "c", "d", "e", "f", "g"].map((slug) => article({ slug }));
    const linked = topic.flatMap((one) => relatedArticles(one, topic, "ar").map((a) => a.slug));
    for (const { slug } of topic) {
      expect(linked.filter((target) => target === slug)).toHaveLength(3);
    }
  });
});

describe("أدلة صفحة البرنامج", () => {
  const about = (slug: string, href?: string) =>
    article({
      slug,
      translations: {
        ar: translation({
          sections: [
            {
              id: "s",
              heading: "سؤال؟",
              blocks: [
                { type: "recommendation", kind: "swimming" },
                ...(href === undefined
                  ? []
                  : [
                      {
                        type: "paragraph" as const,
                        segments: [{ type: "link" as const, text: "الصفحة", href }],
                      },
                    ]),
              ],
            },
          ],
        }),
      },
    });

  it("المربوط بالبرنامج وحده، وما يذكر صفحته أولًا، وبلغة الزائر", () => {
    const visible = [published, about("one"), about("two", "/programs/adult-swimming")];
    expect(programGuides("swimming", visible, "ar").map((a) => a.slug)).toEqual(["two", "one"]);
    expect(programGuides("rehab", visible, "ar")).toEqual([]);
    expect(programGuides("swimming", visible, "en")).toEqual([]);
  });
});

describe("زر اللغة في صفحات المدونة", () => {
  const arabicOnly = article({ slug: "arabic-only", translations: { ar: translation() } });
  const bilingual = article({
    slug: "bilingual",
    translations: { ar: translation(), en: translation() },
  });

  it("مقال مترجم: صفحته نفسها، وغير مترجم: فهرس المدونة بتلك اللغة", () => {
    const visible = [arabicOnly, bilingual];
    expect(alternatePathFor("ar", visible, bilingual)).toBe("/blog/bilingual");
    expect(alternatePathFor("ar", visible, arabicOnly)).toBe("/blog");
    expect(alternatePathFor("ar", visible)).toBe("/blog");
  });

  it("لا مقال باللغة الأخرى أصلًا: الرئيسية، لا فهرس يرد 404", () => {
    expect(alternatePathFor("ar", [arabicOnly], arabicOnly)).toBe("/");
    expect(alternatePathFor("ar", [arabicOnly])).toBe("/");
  });
});

describe("وقت القراءة", () => {
  it("يعد الكلمات لا الرموز", () => {
    expect(countWords("كلمة  أخرى — 3 ثم")).toBe(4);
  });

  it("دقيقة على الأقل، ويقرَّب للأعلى حسب سرعة كل لغة", () => {
    expect(readingMinutes(translation(), "ar")).toBe(1);
    const words = (count: number) => Array.from({ length: count }, () => "كلمة").join(" ");
    const long = translation({
      summary: words(276),
      keyTakeaways: [],
      sections: [{ id: "s", heading: "", blocks: [{ type: "list", items: [words(1)] }] }],
    });
    // 277 كلمة ÷ 138 = 2.007 ⇒ 3 دقائق بالعربية، و÷ 228 = 1.2 ⇒ دقيقتان بالإنجليزية
    expect(readingMinutes(long, "ar")).toBe(3);
    expect(readingMinutes(long, "en")).toBe(2);
  });
});
