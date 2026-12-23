import { describe, expect, it } from "vitest";
import { STATIC_PATHS } from "@/config/routes";
import { lintArticle } from "@/content/copy-lint";
import { launchAsArticles, legacyAsArticles } from "@/test/legacy-articles";
import { RECOMMENDATION_KINDS } from "./recommendation";
import { META_TITLE_HINT } from "./schema";
import { TOPIC_IDS } from "./topics";
import type { Article, ArticleTranslation, Block } from "./types";
import { articleProblems, readinessProblems } from "./validate";

/**
 * حزمة الإطلاق (القرار 150): كل مقال جاهز للنشر شكلًا وإسنادًا بترتيبه، مربوط بخدمة واحدة، بلا سعر في نصه
 * ولا وعد. مراجعة المدرب البشرية بوابة أخرى في القاعدة.
 */
const MIN_ARTICLES = 20;
const MIN_PER_TOPIC = 2;
const MIN_SECTIONS = 5;
const CONTEXT = { staticPaths: STATIC_PATHS };
const articles = launchAsArticles();
const legacy = legacyAsArticles();

function arabic(article: Article): ArticleTranslation {
  const { ar } = article.translations;
  if (ar === undefined) {
    throw new Error(`${article.slug}: بلا نص عربي`);
  }
  return ar;
}

function blocks(article: Article): Block[] {
  return arabic(article).sections.flatMap((section) => section.blocks);
}

/** نص المقال من دون مراجعه، كما يراه القارئ والفاحص. */
function body(article: Article): string {
  return JSON.stringify({ ...arabic(article), sources: [] });
}

describe("حزمة مقالات الإطلاق", () => {
  it("عشرون مقالًا على الأقل، وفي كل قسم مقالان على الأقل", () => {
    expect(articles.length).toBeGreaterThanOrEqual(MIN_ARTICLES);
    for (const topic of TOPIC_IDS) {
      const count = articles.filter((article) => article.topic === topic).length;
      expect(count, topic).toBeGreaterThanOrEqual(MIN_PER_TOPIC);
    }
  });

  it("مع المنقولة: بلا مشكلة شكل ولا معرّف مكرر ولا رابط مكسور ولا مخالفة كتابة", () => {
    expect(articleProblems([...legacy, ...articles], CONTEXT)).toEqual([]);
    expect(articles.flatMap(lintArticle)).toEqual([]);
  });

  it("العناوين والأوصاف لا تتكرر، وعنوان البحث لا يُقص", () => {
    const all = articles.map(arabic);
    for (const pick of [
      (item: ArticleTranslation) => item.title,
      (item: ArticleTranslation) => item.metaTitle,
      (item: ArticleTranslation) => item.description,
    ]) {
      expect(new Set(all.map(pick)).size).toBe(all.length);
    }
    for (const item of all) {
      expect(item.metaTitle?.length ?? 0, item.title).toBeGreaterThan(0);
      expect(item.metaTitle?.length ?? 0, item.title).toBeLessThanOrEqual(META_TITLE_HINT);
    }
  });

  it("كل خدمة لها مقال يقود إليها", () => {
    const kinds = new Set(
      articles
        .flatMap(blocks)
        .flatMap((block) => (block.type === "recommendation" ? [block.kind] : [])),
    );
    expect([...kinds].sort()).toEqual([...RECOMMENDATION_KINDS].sort());
  });
});

describe.each(articles.map((article, index) => ({ slug: article.slug, article, index })))(
  "$slug",
  ({ article, index }) => {
    it("جاهز للنشر بترتيبه: لا يربط إلا بما نُشر قبله أو بالمقالات المنقولة", () => {
      const before = [...legacy, ...articles.slice(0, index)].map(
        (item): Article => ({ ...item, status: "published" }),
      );
      expect(readinessProblems(article, before, CONTEXT)).toEqual([]);
    });

    it("توصية واحدة، وتنبيه سلامة، وجدول أو خطوات، وخمسة أقسام على الأقل", () => {
      const types = blocks(article).map((block) => block.type);
      expect(types.filter((type) => type === "recommendation")).toHaveLength(1);
      expect(types).toContain("note");
      expect(types.some((type) => type === "table" || type === "steps")).toBe(true);
      expect(arabic(article).sections.length).toBeGreaterThanOrEqual(MIN_SECTIONS);
    });

    it("كل إحالة لها مرجع، وكل مرجع مُحال إليه", () => {
      const cited = new Set(
        [...body(article).matchAll(/\[(\d+)\]/gu)].map((match) => Number(match[1])),
      );
      const listed = arabic(article).sources.map((_, position) => position + 1);
      expect([...cited].sort((a, b) => a - b)).toEqual(listed);
    });

    it("الروابط في الفقرات وحدها: بقية الكتل نص صرف لا يرسم الأقواس رابطًا", () => {
      expect(body(article)).not.toMatch(/\]\(/u);
    });

    it("بلا سعر في النص، وبلا وعد بنتيجة مضمونة", () => {
      expect(body(article)).not.toMatch(/ر\.س|ريال/u);
      expect(body(article)).not.toMatch(/نضمن|نتيجة مضمونة|شفاء تام|بلا أي ضرر/u);
    });
  },
);
