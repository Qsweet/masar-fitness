import { Sources, SummaryBox, TableOfContents } from "@/components/blog/article-parts";
import { CoverImage } from "@/components/blog/added-blocks";
import { BlockView } from "@/components/blog/blocks";
import type { Article } from "@/content/blog/types";
import type { AdminDictionary } from "@/i18n/admin";
import type { Locale } from "@/i18n/locales";
import { getSiteContent } from "@/server/content/site-content";
import styles from "./blog.module.css";

/** ترجمة واحدة كما سترسمها الصفحة العامة: العنوان والوصف والغلاف والخلاصة والفهرس والأقسام والمراجع. */
async function LocalePreview({
  article,
  locale,
  admin,
}: {
  readonly article: Article;
  readonly locale: Locale;
  readonly admin: AdminDictionary;
}) {
  const translation = article.translations[locale];
  const label = admin.content.locales[locale];
  if (translation === undefined) {
    return (
      <section className={styles.stage} aria-label={label}>
        <p className={styles.stageLocale}>{label}</p>
        <p>{admin.blog.preview.empty}</p>
      </section>
    );
  }
  const { dictionary } = await getSiteContent(locale);
  const context = { locale, dictionary };
  return (
    <section
      className={styles.stage}
      lang={locale}
      dir={locale === "ar" ? "rtl" : "ltr"}
      aria-label={label}
      data-testid={`blog-preview-${locale}`}
    >
      <p className={styles.stageLocale}>{label}</p>
      <div inert>
        <h2 className={styles.stageTitle}>{translation.title}</h2>
        <p>{translation.description}</p>
        <CoverImage article={article} translation={translation} locale={locale} />
        <SummaryBox translation={translation} dictionary={dictionary} />
        <TableOfContents translation={translation} dictionary={dictionary} />
        {translation.sections.map((section) => (
          <section key={section.id} aria-labelledby={`${locale}-${section.id}-title`}>
            <h3 id={`${locale}-${section.id}-title`} className="title-block">
              {section.heading}
            </h3>
            {section.blocks.map((block, index) => (
              <BlockView key={index} block={block} media={article.media} {...context} />
            ))}
          </section>
        ))}
        <Sources translation={translation} {...context} />
      </div>
    </section>
  );
}

/**
 * معاينة نسخة العمل بلغة واحدة بالمكوّنات العامة نفسها على أرضية الموقع (القرار 121). لغة واحدة في كل مرة
 * فلا تتكرر معرّفات الصفحة. `inert`: تُرى ولا تُنقر؛ الروابط تُفتح من شاشة المراجعة بجانب كل مرجع.
 */
export function ArticlePreview({
  article,
  locale,
  admin,
}: {
  readonly article: Article;
  readonly locale: Locale;
  readonly admin: AdminDictionary;
}) {
  return <LocalePreview article={article} locale={locale} admin={admin} />;
}
