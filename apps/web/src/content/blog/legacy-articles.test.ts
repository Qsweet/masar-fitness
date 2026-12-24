import { describe, expect, it } from "vitest";
import { STATIC_PATHS } from "@/config/routes";
import { lintArticle } from "@/content/copy-lint";
import { legacyAsArticles } from "@/test/legacy-articles";
import { readinessProblems } from "./validate";

/**
 * المقالات المنقولة إلى القاعدة (القرار 124): معرّفاتها كما كانت روابطها، ومسودات بتاريخ تحديثها الأصلي،
 * وعدد مراجعها كما كان؛ وحقائق النادي والإسناد في مقال رمضان كما رُوجعت (لا يدّعي عن النادي ما لم يؤكده
 * المالك، ولا ينسب إلى مرجع ما ليس فيه).
 */
const articles = legacyAsArticles();

describe("المقالات المنقولة", () => {
  it("المعرّفات والحالة والتواريخ وعدد المراجع كما كانت في الكود", () => {
    expect(
      articles.map((article) => [
        article.slug,
        article.status,
        article.updatedAt,
        article.translations.ar?.sources.length,
        article.translations.en?.sources.length,
      ]),
    ).toEqual([
      ["choose-gym-membership-duration-buraidah", "draft", "2026-11-25", 2, 2],
      ["how-much-exercise-per-week-who-guidelines", "draft", "2026-11-25", 3, 3],
      ["training-while-fasting-ramadan-guide", "draft", "2026-11-25", 10, 10],
    ]);
    expect(articles.every((article) => article.reviewer === undefined)).toBe(true);
  });

  it("كل مقال جاهز للنشر وحده: حزمة الإطلاق تربط إليها", () => {
    for (const article of articles) {
      expect(readinessProblems(article, [], { staticPaths: STATIC_PATHS })).toEqual([]);
      expect(lintArticle(article)).toEqual([]);
    }
  });
});

describe("مقال التمرين في رمضان: ادعاءات النادي والإسناد", () => {
  const ramadan = articles.find(
    (article) => article.slug === "training-while-fasting-ramadan-guide",
  );
  const ar = JSON.stringify(ramadan?.translations.ar);
  const en = JSON.stringify(ramadan?.translations.en);

  it("لا تكييف منسوب إلى المكان: الفكرة من المرجع مكان داخلي جيد التهوية", () => {
    expect(ar).not.toMatch(/مكي[ّ]?ف|تكييف/u);
    expect(en).not.toMatch(/air[- ]?condition/iu);
    expect(ar).toContain("مكان داخلي جيد التهوية بعد الإفطار");
    expect(en).toContain("well-ventilated indoor space after iftar");
  });

  it("«لا تطارد أرقامك القياسية صائمًا» نصيحة غير منسوبة إلى أي مرجع", () => {
    const steps = (locale: "ar" | "en") =>
      ramadan?.translations[locale]?.sections
        .find((section) => section.id === "muscle")
        ?.blocks.flatMap((block) => (block.type === "steps" ? block.items : [])) ?? [];
    const personalBest = [
      ...steps("ar").filter((item) => item.includes("أرقامك القياسية")),
      ...steps("en").filter((item) => item.includes("personal bests")),
    ];
    expect(personalBest).toHaveLength(2);
    for (const item of personalBest) {
      expect(item).not.toMatch(/\[\d+\]|review|study|مراجعة|دراسة|توصي/u);
    }
  });
});
