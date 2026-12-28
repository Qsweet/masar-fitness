import { revealProps } from "@/components/motion/reveal-props";
import Image from "next/image";
import Link from "next/link";
import { ButtonLink } from "@/components/ui/button-link";
import { articleCover } from "@/config/article-covers";
import { topicPhoto } from "@/config/blog-photos";
import { PHOTOS, type PhotoKey } from "@/config/photos";
import { articlePath, ROUTES } from "@/config/routes";
import { readingMinutes } from "@/content/blog/reading-time";
import { TOPIC_IDS, topicText, type TopicId } from "@/content/blog/topics";
import type { Article, ArticleTranslation } from "@/content/blog/types";
import { countText } from "@/i18n/count";
import { formatDate } from "@/i18n/dates";
import type { Dictionary } from "@/i18n/dictionaries";
import { fill } from "@/i18n/fill";
import { localizedPath, type Locale } from "@/i18n/locales";
import { softPlaceholder } from "@/lib/soft-placeholder";
import styles from "./blog-index.module.css";

type Listed = Article & { readonly translation: ArticleTranslation };

interface Props {
  readonly articles: readonly Listed[];
  readonly locale: Locale;
  readonly dictionary: Dictionary;
}

function ArticleCard({
  article,
  photo,
  locale,
  dictionary,
}: { readonly article: Listed; readonly photo: PhotoKey } & Omit<Props, "articles">) {
  const { blog } = dictionary;
  const image = articleCover(article.slug)?.image ?? PHOTOS[photo];
  const minutes = countText(readingMinutes(article.translation, locale), blog.minutes);
  return (
    <li className={styles.card}>
      <div className={styles.photo}>
        <Image
          src={image}
          alt=""
          fill
          placeholder={softPlaceholder(image)}
          sizes="(min-width: 48rem) 45vw, 100vw"
        />
        <span className={styles.chip}>{topicText(dictionary, article.topic).label}</span>
      </div>
      <div className={styles.body}>
        <h3 className={styles.cardTitle}>
          <Link href={localizedPath(locale, articlePath(article.slug))}>
            {article.translation.title}
          </Link>
        </h3>
        <p>{article.translation.description}</p>
        <p className={styles.meta}>
          {article.publishedAt === undefined ? null : (
            <>
              <time dateTime={article.publishedAt}>
                {fill(blog.published, { date: formatDate(article.publishedAt, locale) })}
              </time>{" "}
              /{" "}
            </>
          )}
          {fill(blog.readingTime, { minutes })}
        </p>
      </div>
    </li>
  );
}

/**
 * تنبيه واحد أعلى الفهرس حين تُعرض مسودات (نسخة المعاينة فقط): يقول ما هي ومتى حُدّثت آخر مرة،
 * بدل شارة وتاريخ مكررين على كل بطاقة. التاريخ حقيقي: أحدث updatedAt بين المسودات.
 */
function DraftsNotice({ articles, locale, dictionary }: Props) {
  const drafts = articles.filter((article) => article.status === "draft");
  const latest = drafts
    .map((article) => article.updatedAt)
    .sort()
    .at(-1);
  if (latest === undefined) {
    return null;
  }
  const { blog } = dictionary;
  return (
    <p role="note" className={styles.notice}>
      <strong>{blog.draftsNotice}</strong> {blog.draftNote}{" "}
      <time dateTime={latest}>
        {fill(blog.draftsUpdated, { date: formatDate(latest, locale) })}
      </time>
    </p>
  );
}

/** روابط الأقسام أعلى الفهرس: قسم واحد لا يحتاج فهرسًا. */
function TopicsNav({
  topics,
  dictionary,
}: Pick<Props, "dictionary"> & { readonly topics: readonly TopicId[] }) {
  if (topics.length <= 1) {
    return null;
  }
  return (
    <nav aria-label={dictionary.blog.topicsNav} className={styles.topicsNav}>
      <ul>
        {topics.map((topic) => (
          <li key={topic}>
            <a href={`#topic-${topic}`}>{topicText(dictionary, topic).label}</a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** ما يظهر من كل قسم قبل «المزيد». قسم لا يزيد عليه إلا بمقال واحد يظهر كاملًا. */
const FIRST_SHOWN = 2;

/** قسم بأول مقالاته، والباقي في `details`: روابطه في HTML وتُفتح بلا JavaScript. */
function TopicSection({
  topic,
  articles,
  locale,
  dictionary,
}: Props & { readonly topic: TopicId }) {
  const text = topicText(dictionary, topic);
  const shown = articles.length > FIRST_SHOWN + 1 ? FIRST_SHOWN : articles.length;
  const card = (article: Listed, index: number) => (
    <ArticleCard
      key={article.slug}
      article={article}
      photo={topicPhoto(topic, index)}
      locale={locale}
      dictionary={dictionary}
    />
  );
  return (
    <section aria-labelledby={`topic-${topic}`} className={styles.topic}>
      <h2 id={`topic-${topic}`} className="title-block">
        {text.label}
      </h2>
      <p className="muted">{text.lead}</p>
      <ul className={styles.cards} {...revealProps("stagger")}>
        {articles.slice(0, shown).map(card)}
      </ul>
      {shown === articles.length ? null : (
        <details className={styles.rest}>
          <summary>
            {dictionary.blog.more} <span>({articles.length - shown})</span>
            <span className="sr-only">: {text.label}</span>
          </summary>
          <ul className={styles.cards}>
            {articles.slice(shown).map((article, index) => card(article, shown + index))}
          </ul>
        </details>
      )}
    </section>
  );
}

/** فهرس المدونة مجمّعًا بالموضوع بترتيب TOPIC_IDS، ولا يظهر موضوع بلا مقال. */
export function BlogIndex({ articles, locale, dictionary }: Props) {
  const groups = TOPIC_IDS.map((topic) => ({
    topic,
    items: articles.filter((article) => article.topic === topic),
  })).filter((group) => group.items.length > 0);
  return (
    <div className="container">
      <DraftsNotice articles={articles} locale={locale} dictionary={dictionary} />
      <TopicsNav topics={groups.map((group) => group.topic)} dictionary={dictionary} />
      {groups.map(({ topic, items }) => (
        <TopicSection
          key={topic}
          topic={topic}
          articles={items}
          locale={locale}
          dictionary={dictionary}
        />
      ))}
      <aside className={styles.tool} aria-label={dictionary.tools.costPerVisit.title}>
        <p className={styles.toolTitle}>{dictionary.tools.costPerVisit.title}</p>
        <p>{dictionary.tools.costPerVisit.lead}</p>
        <ButtonLink href={localizedPath(locale, ROUTES.costPerVisit)} variant="primary">
          {dictionary.tools.footerLink}
        </ButtonLink>
      </aside>
    </div>
  );
}
