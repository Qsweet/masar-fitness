import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArticleView } from "@/components/blog/article-view";
import { JsonLd } from "@/components/json-ld";
import { PageShell } from "@/components/page-shell";
import { articlePath } from "@/config/routes";
import { articleCrumbs } from "@/content/blog/crumbs";
import { topicText } from "@/content/blog/topics";
import { alternatePathFor, articleLocales, relatedArticles } from "@/content/blog/visibility";
import { isLocale, LOCALES } from "@/i18n/locales";
import { getVisibleArticle, getVisibleArticles } from "@/server/blog";
import { pageMetadata } from "@/server/metadata";
import { articleImageUrl, articleShareImage, siteIdentity } from "@/server/site-identity";
import { articleGraph } from "@/server/structured-data";
import { getSiteContent } from "@/server/content/site-content";

type Props = PageProps<"/[locale]/blog/[slug]">;

/** المقال الظاهر في الوضع الحالي بترجمة لغة الزائر، أو لا شيء (404). */
async function resolve(params: Props["params"]) {
  const { locale, slug } = await params;
  if (!isLocale(locale)) {
    return undefined;
  }
  const article = await getVisibleArticle(slug);
  const translation = article?.translations[locale];
  return article === undefined || translation === undefined
    ? undefined
    : { locale, article, translation };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const found = await resolve(params);
  if (found === undefined) {
    return {};
  }
  const { locale, article, translation } = found;
  return pageMetadata({
    locale,
    path: articlePath(article.slug),
    title: translation.metaTitle ?? translation.title,
    description: translation.description,
    locales: articleLocales(article, LOCALES),
    article: {
      modifiedTime: article.updatedAt,
      ...(article.publishedAt === undefined ? {} : { publishedTime: article.publishedAt }),
    },
    noindex: article.status !== "published",
    section: "blog",
    shareImage: articleShareImage(article, translation, locale),
  });
}

export default async function ArticlePage({ params }: Props) {
  const found = await resolve(params);
  if (found === undefined) {
    notFound();
  }
  const { locale, article, translation } = found;
  const [{ dictionary }, visible] = await Promise.all([
    getSiteContent(locale),
    getVisibleArticles(),
  ]);
  const graph = articleGraph(siteIdentity(locale, dictionary.club.name), {
    article,
    translation,
    crumbs: articleCrumbs(dictionary, translation.title, article.slug),
    imageUrl: articleImageUrl(article, translation, locale),
    section: topicText(dictionary, article.topic).label,
  });
  return (
    <PageShell
      locale={locale}
      path={articlePath(article.slug)}
      alternatePath={alternatePathFor(locale, visible, article)}
    >
      <ArticleView
        article={article}
        translation={translation}
        related={relatedArticles(article, visible, locale)}
        locale={locale}
        dictionary={dictionary}
      />
      <JsonLd data={graph} />
    </PageShell>
  );
}
