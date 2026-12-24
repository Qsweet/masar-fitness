import { articlePath } from "@/config/routes";
import { LOCALES, type Locale } from "@/i18n/locales";
import { articleSchema, isInternalHref } from "./schema";
import type { Article, ArticleTranslation, Block } from "./types";

export interface ValidationContext {
  /** مسارات الموقع الثابتة التي يجوز ربطها من مقال */
  readonly staticPaths: readonly string[];
}

/** معرّفات مستعملة في صفحة المقال نفسها: قسم بالاسم نفسه يكسر المرساة. */
const RESERVED_IDS = new Set(["main", "top", "summary", "toc", "sources", "related"]);
const SUMMARY_MIN_SENTENCES = 2;
const SUMMARY_MAX_SENTENCES = 3;
/** نهاية جملة: نقطة أو علامة استفهام أو تعجب يتبعها فراغ أو نهاية النص (فلا يُعد ‎2.5‎ نهاية). */
const SENTENCE_END = /[.!?؟](?=\s|$)/u;

type Problems = string[];

function translationsOf(article: Article): [Locale, ArticleTranslation][] {
  return LOCALES.flatMap((locale) => {
    const translation = article.translations[locale];
    return translation === undefined ? [] : [[locale, translation] as [Locale, ArticleTranslation]];
  });
}

export function countSentences(text: string): number {
  return text
    .split(SENTENCE_END)
    .map((part) => part.trim())
    .filter((part) => part.length > 0).length;
}

function linksOf(block: Block): string[] {
  return block.type === "paragraph"
    ? block.segments.flatMap((segment) => (segment.type === "link" ? [segment.href] : []))
    : [];
}

/** المسار بلا استعلام ولا مرساة: ‎/memberships#compare‎ ← ‎/memberships‎ */
function bareRoute(href: string): string {
  return href.split(/[?#]/u)[0] ?? href;
}

function checkInternalLink(
  href: string,
  where: string,
  source: { article: Article; locale: Locale },
  all: readonly Article[],
  context: ValidationContext,
): string | undefined {
  const route = bareRoute(href);
  if (context.staticPaths.includes(route)) {
    return undefined;
  }
  const target = all.find((candidate) => articlePath(candidate.slug) === route);
  if (target === undefined) {
    return `${where}: internal link ${href} does not resolve to a site route`;
  }
  if (target.translations[source.locale] === undefined) {
    return `${where}: linked article ${target.slug} has no ${source.locale} translation`;
  }
  if (source.article.status === "published" && target.status !== "published") {
    return `${where}: published article links to unpublished ${target.slug}`;
  }
  return undefined;
}

function checkSections(
  article: Article,
  locale: Locale,
  translation: ArticleTranslation,
  all: readonly Article[],
  context: ValidationContext,
): Problems {
  const problems: Problems = [];
  const seen = new Set<string>();
  let recommendations = 0;
  for (const section of translation.sections) {
    const where = `${article.slug} [${locale}] #${section.id}`;
    if (seen.has(section.id)) {
      problems.push(`${where}: duplicate section id`);
    }
    if (RESERVED_IDS.has(section.id)) {
      problems.push(`${where}: section id is reserved by the page`);
    }
    seen.add(section.id);
    for (const block of section.blocks) {
      recommendations += block.type === "recommendation" ? 1 : 0;
      problems.push(...checkTable(block, where), ...checkImage(block, where, article));
      for (const href of linksOf(block).filter(isInternalHref)) {
        const problem = checkInternalLink(href, where, { article, locale }, all, context);
        problems.push(...(problem === undefined ? [] : [problem]));
      }
    }
  }
  if (recommendations > 1) {
    problems.push(`${article.slug} [${locale}]: at most one in-text recommendation`);
  }
  return problems;
}

function checkTable(block: Block, where: string): Problems {
  if (block.type !== "table") {
    return [];
  }
  return block.rows.some((row) => row.length !== block.head.length)
    ? [
        `${where}: table "${block.caption ?? block.head.join(" | ")}" has rows that do not match its header`,
      ]
    : [];
}

/** صورة الكتلة من صور المقال المحمّلة، أي من مكتبة ناديه. */
function checkImage(block: Block, where: string, article: Article): Problems {
  if (block.type !== "image" || article.media === undefined) {
    return [];
  }
  return Object.hasOwn(article.media, block.assetId)
    ? []
    : [`${where}: image ${block.assetId} is not in the article media`];
}

function checkDates(article: Article): Problems {
  const problems: Problems = [];
  if (article.publishedAt !== undefined && article.updatedAt < article.publishedAt) {
    problems.push(`${article.slug}: updatedAt is before publishedAt`);
  }
  return problems;
}

/**
 * بوابة المحتوى: ما يلزم المقال المنشور فوق الشكل الصحيح. موافقة المراجع المسمّى ومرجعه الموثّق بوابة
 * القاعدة (`blogPublishBlockers` داخل معاملة النشر)؛ هنا يكفي أن يُعرض باسم مراجع ظاهر وتاريخه. منشور بلا
 * أي مراجعة هو من دفعة الإطلاق (القرار 152): يُعرض بلا مراجع. ومراجعة سقط صاحبها تُخفيه كما كانت.
 */
function checkPublishGate(article: Article): Problems {
  if (article.status !== "published") {
    return [];
  }
  const problems: Problems = [];
  const fail = (reason: string) => problems.push(`${article.slug}: published but ${reason}`);
  if (article.publishedAt === undefined) {
    fail("has no publishedAt");
  }
  if (article.reviewer !== undefined && article.reviewedAt === undefined) {
    fail("has no reviewedAt");
  }
  if (article.reviewedAt !== undefined && article.reviewer === undefined) {
    fail("has no public reviewer");
  }
  for (const [locale, translation] of translationsOf(article)) {
    problems.push(...checkPublishedTranslation(article.slug, locale, translation));
  }
  return problems;
}

function checkPublishedTranslation(
  slug: string,
  locale: Locale,
  translation: ArticleTranslation,
): Problems {
  const where = `${slug} [${locale}]: published but`;
  const problems: Problems = [];
  const sentences = countSentences(translation.summary ?? "");
  if (translation.summary === undefined) {
    problems.push(`${where} has no summary`);
  } else if (sentences < SUMMARY_MIN_SENTENCES || sentences > SUMMARY_MAX_SENTENCES) {
    problems.push(`${where} the summary has ${String(sentences)} sentences (needs 2–3)`);
  }
  if (translation.keyTakeaways.length === 0) {
    problems.push(`${where} has no key takeaways`);
  }
  if (translation.sources.length === 0) {
    problems.push(`${where} has no sources`);
  }
  return problems;
}

function checkUniqueSlugs(articles: readonly Article[]): Problems {
  const seen = new Set<string>();
  const problems: Problems = [];
  for (const { slug } of articles) {
    if (seen.has(slug)) {
      problems.push(`${slug}: duplicate slug`);
    }
    seen.add(slug);
  }
  return problems;
}

/** ما يُكتب في المقال؛ المراجع البشري والمؤلف والصور يضيفها القارئ من القاعدة فلا يفحصها المخطط. */
const LOADED_KEYS: ReadonlySet<string> = new Set(["reviewer", "author", "media"]);

function writtenPart(article: Article): Record<string, unknown> {
  return Object.fromEntries(Object.entries(article).filter(([key]) => !LOADED_KEYS.has(key)));
}

/** الشكل المكتوب وحده. */
function checkShape(article: Article): Problems {
  const result = articleSchema.safeParse(writtenPart(article));
  return result.success
    ? []
    : result.error.issues.map(
        (issue) => `${article.slug}: ${issue.path.join(".")}: ${issue.message}`,
      );
}

/** كل مشكلات قائمة المقالات: الشكل، وتفرد المعرّفات، والروابط الداخلية، والتواريخ، وبوابة النشر. */
export function articleProblems(
  articles: readonly Article[],
  context: ValidationContext,
): string[] {
  return [
    ...checkUniqueSlugs(articles),
    ...articles.flatMap((article) => {
      const shape = checkShape(article);
      if (shape.length > 0) {
        return shape;
      }
      return [
        ...checkDates(article),
        ...checkPublishGate(article),
        ...translationsOf(article).flatMap(([locale, translation]) =>
          checkSections(article, locale, translation, articles, context),
        ),
      ];
    }),
  ];
}

/**
 * جاهزية نسخة للنشر (قبل الضغط وعند النشر): ما يلزم المنشور من المحتوى (الشكل، والخلاصة، والنقاط، والمراجع،
 * والأقسام والروابط بين المنشور). التواريخ والمراجع البشري تضيفها معاملة النشر وبوابتها في القاعدة.
 */
export function readinessProblems(
  article: Article,
  published: readonly Article[],
  context: ValidationContext,
): string[] {
  const candidate: Article = { ...article, status: "published" };
  const shape = checkShape(candidate);
  if (shape.length > 0) {
    return shape;
  }
  return translationsOf(candidate).flatMap(([locale, translation]) => [
    ...checkPublishedTranslation(candidate.slug, locale, translation),
    ...checkSections(candidate, locale, translation, [candidate, ...published], context),
  ]);
}

function belongsTo(problem: string, slug: string): boolean {
  return problem.startsWith(`${slug}:`) || problem.startsWith(`${slug} [`);
}

/**
 * المقالات السليمة وحدها ومشكلات المستبعدة: مقال من القاعدة يخالف الشكل أو البوابة لا يُعرض ناقصًا
 * ولا يُسقط الموقع كله، بل يُستبعد ويُسجَّل. الاستبعاد قد يكسر رابطًا إليه في غيره، فيُعاد حتى يثبت.
 */
export function partitionArticles(
  articles: readonly Article[],
  context: ValidationContext,
): { readonly valid: readonly Article[]; readonly problems: readonly string[] } {
  let valid = articles;
  const problems: string[] = [];
  for (;;) {
    const found = articleProblems(valid, context);
    const kept = valid.filter(
      (article) => !found.some((problem) => belongsTo(problem, article.slug)),
    );
    problems.push(...found);
    if (kept.length === valid.length) {
      return { valid: kept, problems };
    }
    valid = kept;
  }
}
