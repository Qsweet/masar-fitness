import Link from "next/link";
import { PageIntro } from "@/components/page-intro";
import { MediaPicture } from "@/components/ui/media-picture";
import { articlePath } from "@/config/routes";
import type { Article, ArticleTranslation, BlogPerson } from "@/content/blog/types";
import type { Dictionary } from "@/i18n/dictionaries";
import { fill } from "@/i18n/fill";
import { localizedPath, type Locale } from "@/i18n/locales";
import styles from "./person.module.css";

type Listed = Article & { readonly translation: ArticleTranslation };

interface PersonViewProps {
  readonly person: BlogPerson;
  readonly reviewed: readonly Listed[];
  readonly written: readonly Listed[];
  readonly locale: Locale;
  readonly dictionary: Dictionary;
}

function ArticleList({
  title,
  articles,
  locale,
  id,
}: {
  readonly title: string;
  readonly articles: readonly Listed[];
  readonly locale: Locale;
  readonly id: string;
}) {
  if (articles.length === 0) {
    return null;
  }
  return (
    <section aria-labelledby={id} className={styles.block}>
      <h2 id={id} className="title-block">
        {title}
      </h2>
      <ul className={styles.articles}>
        {articles.map((article) => (
          <li key={article.slug}>
            <Link href={localizedPath(locale, articlePath(article.slug))}>
              {article.translation.title}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * صفحة شخص حقيقي (القرار 123): اسمه وصفته ومؤهله كما أرسلها المالك، ونبذته وصورته إن وُجدتا بموافقته،
 * والمقالات المنشورة التي راجعها أو كتبها. كلها على الخادم.
 */
export function PersonView({ person, reviewed, written, locale, dictionary }: PersonViewProps) {
  const text = dictionary.blog.person;
  const credential = person.credential[locale];
  const bio = person.bio[locale];
  return (
    <article>
      <PageIntro title={person.name[locale]} lead={person.role[locale]} size="article" />
      <div className="container">
        <div className={styles.body}>
          {person.photo === null ? null : (
            <div className={styles.photo}>
              <MediaPicture
                image={person.photo}
                sizes="12rem"
                alt={fill(text.photoAlt, { name: person.name[locale] })}
                loading="eager"
              />
            </div>
          )}
          {credential === "" ? null : (
            <section aria-labelledby="credential-title" className={styles.block}>
              <h2 id="credential-title" className="title-block">
                {text.credentialTitle}
              </h2>
              <p>{credential}</p>
            </section>
          )}
          {bio === "" ? null : (
            <section aria-labelledby="bio-title" className={styles.block}>
              <h2 id="bio-title" className="title-block">
                {text.bioTitle}
              </h2>
              <p className={styles.bio}>{bio}</p>
            </section>
          )}
          <ArticleList
            id="reviewed-title"
            title={text.reviewedTitle}
            articles={reviewed}
            locale={locale}
          />
          <ArticleList
            id="written-title"
            title={text.writtenTitle}
            articles={written}
            locale={locale}
          />
        </div>
      </div>
    </article>
  );
}
