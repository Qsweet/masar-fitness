import type { SlideImage } from "@masar/domain";
import Image from "next/image";
import { MediaPicture } from "@/components/ui/media-picture";
import { articleCover } from "@/config/article-covers";
import type { Article, ArticleTranslation, Block } from "@/content/blog/types";
import type { Locale } from "@/i18n/locales";
import { cx } from "@/lib/cx";
import styles from "./blocks.module.css";

/**
 * الكتل المضافة مع المدونة في القاعدة (القرار 121): الاقتباس، والسؤال الشائع ظاهرًا بجوابه (لا FAQPage:
 * القرار 97)، والصورة من مكتبة النادي بنصها البديل، وصورة الغلاف. كلها على الخادم ولا HTML خام.
 */
/** عرض جسم المقال (‎50rem‎): الصورة لا تتجاوزه، وعلى الهاتف عرض الشاشة. */
const BODY_SIZES = "(max-width: 52rem) 100vw, 50rem";

function Figure({
  image,
  alt,
  caption,
  className,
}: {
  readonly image: SlideImage;
  readonly alt: string;
  readonly caption?: string | undefined;
  readonly className?: string | undefined;
}) {
  return (
    <figure className={cx(styles.figure, className)}>
      <MediaPicture image={image} sizes={BODY_SIZES} alt={alt} loading="lazy" />
      {caption === undefined ? null : <figcaption className={styles.caption}>{caption}</figcaption>}
    </figure>
  );
}

/** غلاف المقال المصمَّم (القرار 212): قد يظهر في أول شاشة، فلا يؤجَّل تحميله. */
function DesignedCover({ slug, locale }: { readonly slug: string; readonly locale: Locale }) {
  const cover = articleCover(slug);
  return cover === undefined ? null : (
    <figure className={cx(styles.figure, styles.cover)}>
      <Image src={cover.image} alt={cover.alt[locale]} sizes={BODY_SIZES} loading="eager" />
    </figure>
  );
}

/** صورة الغلاف فوق الخلاصة: غلاف الترجمة من المكتبة إن وُجد، وإلا الغلاف المصمَّم. */
export function CoverImage({
  article,
  translation,
  locale,
}: {
  readonly article: Article;
  readonly translation: ArticleTranslation;
  readonly locale: Locale;
}) {
  const { cover } = translation;
  const image = cover === undefined ? undefined : article.media?.[cover.assetId];
  return image === undefined || cover === undefined ? (
    <DesignedCover slug={article.slug} locale={locale} />
  ) : (
    <Figure image={image} alt={cover.alt} className={styles.cover} />
  );
}

type BlockOf<K extends Block["type"]> = Extract<Block, { readonly type: K }>;

export function QuoteBlock({ block }: { readonly block: BlockOf<"quote"> }) {
  return (
    <blockquote className={styles.quote}>
      <p dir="auto">{block.text}</p>
      {block.cite === undefined ? null : <cite>{block.cite}</cite>}
    </blockquote>
  );
}

export function FaqBlock({ block }: { readonly block: BlockOf<"faq"> }) {
  return (
    <div className={styles.faq}>
      <h3 className={styles.faqQuestion}>{block.question}</h3>
      <p className={styles.faqAnswer}>{block.answer}</p>
    </div>
  );
}

/** صورة الكتلة من صور المقال المحمّلة؛ صورة غائبة (لا يجوز بعد البوابة) لا تُرسم. */
export function ImageBlock({
  block,
  media,
}: {
  readonly block: BlockOf<"image">;
  readonly media: Article["media"];
}) {
  const image = media?.[block.assetId];
  return image === undefined ? null : (
    <Figure image={image} alt={block.alt} caption={block.caption} />
  );
}
