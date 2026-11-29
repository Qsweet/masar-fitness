import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PersonView } from "@/components/blog/person-view";
import { JsonLd } from "@/components/json-ld";
import { PageShell } from "@/components/page-shell";
import { personPath } from "@/config/routes";
import { articlesInLocale } from "@/content/blog/visibility";
import { personCrumbs } from "@/content/crumbs";
import { fill } from "@/i18n/fill";
import { isLocale } from "@/i18n/locales";
import { getPublicPerson, getPublishedArticles } from "@/server/blog";
import { getSiteContent } from "@/server/content/site-content";
import { pageMetadata } from "@/server/metadata";
import { siteIdentity } from "@/server/site-identity";
import { personGraph } from "@/server/structured-data-pages";

type Props = PageProps<"/[locale]/team/[slug]">;

/** الشخص الظاهر (نشط موافق) بلغة الزائر إن كانت لصفحته، وإلا لا شيء (404). */
async function resolve(params: Props["params"]) {
  const { locale, slug } = await params;
  if (!isLocale(locale)) {
    return undefined;
  }
  const person = await getPublicPerson(slug);
  return person?.locales.includes(locale) === true ? { locale, person } : undefined;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const found = await resolve(params);
  if (found === undefined) {
    return {};
  }
  const { locale, person } = found;
  const { dictionary } = await getSiteContent(locale);
  return pageMetadata({
    locale,
    path: personPath(person.slug),
    title: person.name[locale],
    description: fill(dictionary.blog.person.metaDescription, {
      name: person.name[locale],
      role: person.role[locale],
      club: dictionary.club.name,
    }),
    locales: person.locales,
    section: "blog",
  });
}

/** صفحة شخص حقيقي (القرار 123): مخفية (404) حتى يكون نشطًا وموافقًا على النشر. */
export default async function PersonPage({ params }: Props) {
  const found = await resolve(params);
  if (found === undefined) {
    notFound();
  }
  const { locale, person } = found;
  const [{ dictionary }, published] = await Promise.all([
    getSiteContent(locale),
    getPublishedArticles(),
  ]);
  const listed = articlesInLocale(published, locale);
  const name = person.name[locale];
  const crumbs = personCrumbs(dictionary, name, person.slug);
  return (
    <PageShell locale={locale} path={personPath(person.slug)}>
      <PersonView
        person={person}
        reviewed={listed.filter((article) => article.reviewer?.slug === person.slug)}
        written={listed.filter((article) => article.author?.slug === person.slug)}
        locale={locale}
        dictionary={dictionary}
      />
      <JsonLd
        data={personGraph(
          siteIdentity(locale, dictionary.club.name),
          { path: personPath(person.slug), title: name, description: person.role[locale], crumbs },
          person,
        )}
      />
    </PageShell>
  );
}
