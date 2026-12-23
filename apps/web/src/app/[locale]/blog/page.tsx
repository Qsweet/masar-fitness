import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BlogIndex } from "@/components/blog/blog-index";
import { JsonLd } from "@/components/json-ld";
import { PageIntro } from "@/components/page-intro";
import { PageShell } from "@/components/page-shell";
import { PHOTOS } from "@/config/photos";
import { ROUTES } from "@/config/routes";
import { alternatePathFor, articlesInLocale } from "@/content/blog/visibility";
import { blogCrumbs } from "@/content/crumbs";
import { defaultDictionary } from "@/i18n/dictionaries";
import { isLocale } from "@/i18n/locales";
import { getVisibleArticles, visibleBlogLocales } from "@/server/blog";
import { pageMetadata } from "@/server/metadata";
import { siteIdentity } from "@/server/site-identity";
import { blogIndexGraph } from "@/server/structured-data-pages";
import { getSiteContent } from "@/server/content/site-content";

type Props = PageProps<"/[locale]/blog">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) {
    return {};
  }
  const { blog } = defaultDictionary(locale);
  return pageMetadata({
    locale,
    path: ROUTES.blog,
    title: blog.title,
    description: blog.metaDescription,
    locales: await visibleBlogLocales(),
    section: "blog",
  });
}

/** فهرس المدونة. بلا مقال ظاهر بهذه اللغة ⇒ 404، لا صفحة فارغة. */
export default async function BlogPage({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) {
    notFound();
  }
  const visible = await getVisibleArticles();
  const articles = articlesInLocale(visible, locale);
  if (articles.length === 0) {
    notFound();
  }
  const { dictionary } = await getSiteContent(locale);
  return (
    <PageShell locale={locale} path={ROUTES.blog} alternatePath={alternatePathFor(locale, visible)}>
      <PageIntro
        title={dictionary.blog.title}
        lead={dictionary.blog.intro}
        photo={PHOTOS.dumbbellRacks}
      />
      <BlogIndex articles={articles} locale={locale} dictionary={dictionary} />
      <JsonLd
        data={blogIndexGraph(
          siteIdentity(locale, dictionary.club.name),
          {
            path: ROUTES.blog,
            title: dictionary.blog.title,
            description: dictionary.blog.metaDescription,
            crumbs: blogCrumbs(dictionary),
          },
          articles.map((article) => ({ slug: article.slug, title: article.translation.title })),
        )}
      />
    </PageShell>
  );
}
