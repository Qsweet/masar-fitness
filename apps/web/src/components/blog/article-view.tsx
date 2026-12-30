import { PageIntro } from "@/components/page-intro";
import { readingMinutes } from "@/content/blog/reading-time";
import { articleTarget } from "@/content/blog/recommendation";
import type { Article, ArticleTranslation } from "@/content/blog/types";
import type { Dictionary } from "@/i18n/dictionaries";
import type { Locale } from "@/i18n/locales";
import {
  ArticleMeta,
  ArticleTrail,
  ClubLinks,
  Related,
  Sources,
  SummaryBox,
  TableOfContents,
} from "./article-parts";
import { CoverImage } from "./added-blocks";
import { BlockView } from "./blocks";
import { Recommendation } from "./recommendation";
import styles from "./article.module.css";

interface ArticleViewProps {
  readonly article: Article;
  readonly translation: ArticleTranslation;
  readonly related: readonly (Article & { readonly translation: ArticleTranslation })[];
  readonly locale: Locale;
  readonly dictionary: Dictionary;
}

/**
 * المقال كاملًا على الخادم: رأس أسود بالموضوع والعنوان والتواريخ والمراجع، ثم الخلاصة الصفراء،
 * والفهرس، والأقسام بعناوين أسئلة، والتوصية الحية في النهاية، والمراجع، ومقالات الموضوع نفسه.
 */
export function ArticleView(props: ArticleViewProps) {
  const { article, translation, related, locale, dictionary } = props;
  const context = { locale, dictionary };
  const target = articleTarget(translation);
  return (
    <article>
      {article.status === "draft" ? (
        <p role="note" className={styles.draft}>
          <strong>{dictionary.blog.draftBanner}</strong> {dictionary.blog.draftNote}
        </p>
      ) : null}
      <PageIntro
        title={translation.title}
        lead={translation.description}
        before={<ArticleTrail article={article} title={translation.title} {...context} />}
        size="article"
      >
        <ArticleMeta article={article} minutes={readingMinutes(translation, locale)} {...context} />
      </PageIntro>
      <div className="container">
        <div className={styles.body}>
          <CoverImage article={article} translation={translation} locale={locale} />
          <SummaryBox translation={translation} dictionary={dictionary} />
          <TableOfContents translation={translation} dictionary={dictionary} />
          {translation.sections.map((section) => (
            <section
              key={section.id}
              id={section.id}
              aria-labelledby={`${section.id}-title`}
              className={styles.block}
            >
              <h2 id={`${section.id}-title`} className="title-block">
                {section.heading}
              </h2>
              {section.blocks.map((block, index) => (
                <BlockView key={index} block={block} media={article.media} {...context} />
              ))}
            </section>
          ))}
          <Recommendation target={target} {...context} />
          <ClubLinks article={article} target={target} {...context} />
          <Sources translation={translation} {...context} />
          <Related articles={related} {...context} />
        </div>
      </div>
    </article>
  );
}
