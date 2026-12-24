import type { ProgramId } from "@masar/domain";
import { articlePath, PROGRAM_ROUTES, ROUTES } from "@/config/routes";
import { LOCALES, type Locale } from "@/i18n/locales";
import { articleTarget } from "./recommendation";
import type { Article, ArticleTranslation } from "./types";

/**
 * قاعدة الظهور: الإنتاج (الموقع قابل للفهرسة) يعرض المنشور فقط. نسخة المعاينة (غير قابلة للفهرسة)
 * تعرض المسودات أيضًا بشريط «مسودة» وnoindex، ليراجعها المدرب في مكانها.
 */
export function visibleArticles(
  articles: readonly Article[],
  siteIndexable: boolean,
): readonly Article[] {
  return siteIndexable ? articles.filter(isPublished) : articles;
}

export function isPublished(article: Article): boolean {
  return article.status === "published";
}

/** المقالات التي لها ترجمة بهذه اللغة، الأحدث تحديثًا أولًا. */
export function articlesInLocale(
  articles: readonly Article[],
  locale: Locale,
): readonly (Article & { readonly translation: ArticleTranslation })[] {
  return articles
    .flatMap((article) => {
      const translation = article.translations[locale];
      return translation === undefined ? [] : [{ ...article, translation }];
    })
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

/** اللغات التي فيها مقال ظاهر واحد على الأقل: تحدد ظهور رابط المدونة وبدائل لغة الفهرس. */
export function localesWithArticles(
  articles: readonly Article[],
  locales: readonly Locale[],
): Locale[] {
  return locales.filter((locale) => articlesInLocale(articles, locale).length > 0);
}

/** لغات المقال الفعلية: لا يُذكر في hreflang إلا ترجمة موجودة. */
export function articleLocales(article: Article, locales: readonly Locale[]): Locale[] {
  return locales.filter((locale) => article.translations[locale] !== undefined);
}

/** زر اللغة في صفحات المدونة: ترجمة المقال، أو فهرس المدونة، أو الرئيسية، بأول صفحة موجودة باللغة الأخرى. */
export function alternatePathFor(
  locale: Locale,
  visible: readonly Article[],
  article?: Article,
): string {
  const others = LOCALES.filter((candidate) => candidate !== locale);
  if (article !== undefined && articleLocales(article, others).length > 0) {
    return articlePath(article.slug);
  }
  return localesWithArticles(visible, others).length > 0 ? ROUTES.blog : ROUTES.home;
}

const RELATED_LIMIT = 3;

type LocalizedArticle = Article & { readonly translation: ArticleTranslation };

/**
 * مقالات من الموضوع نفسه بلغة القارئ: التي تلي المقال الحالي في ترتيب ثابت بالمعرّف، والأخير يعود إلى
 * الأول. فكل مقال يصله رابط من مقالات موضوعه، ولا تحتكر الأحدث الروابط ويبقى غيرها بلا رابط.
 */
export function relatedArticles(
  article: Article,
  visible: readonly Article[],
  locale: Locale,
): readonly LocalizedArticle[] {
  const others = [
    ...articlesInLocale(
      visible.filter((other) => other.topic === article.topic && other.slug !== article.slug),
      locale,
    ),
  ].sort((a, b) => (a.slug < b.slug ? -1 : 1));
  const next = others.filter((other) => other.slug > article.slug);
  const wrapped = others.filter((other) => other.slug < article.slug);
  return [...next, ...wrapped].slice(0, RELATED_LIMIT);
}

const GUIDES_LIMIT = 3;

function linksTo(translation: ArticleTranslation, href: string): boolean {
  return translation.sections
    .flatMap((section) => section.blocks)
    .some(
      (block) =>
        block.type === "paragraph" &&
        block.segments.some((segment) => segment.type === "link" && segment.href === href),
    );
}

/** أدلة صفحة البرنامج: مقالات ربطها المحرر به، وما يذكر صفحته في نصه أولًا. */
export function programGuides(
  program: ProgramId,
  visible: readonly Article[],
  locale: Locale,
): readonly LocalizedArticle[] {
  const guides = articlesInLocale(visible, locale).filter(
    (article) => articleTarget(article.translation).kind === program,
  );
  const mentions = (article: LocalizedArticle) =>
    linksTo(article.translation, PROGRAM_ROUTES[program]);
  return [...guides.filter(mentions), ...guides.filter((article) => !mentions(article))].slice(
    0,
    GUIDES_LIMIT,
  );
}
