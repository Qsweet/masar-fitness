import { revealProps } from "@/components/motion/reveal-props";
import type { SettingValues } from "@masar/domain";
import { SectionHead } from "@/components/ui/section-head";
import { localizedText, textLocale } from "@/content/site/club-links";
import type { Dictionary } from "@/i18n/dictionaries";
import type { Locale } from "@/i18n/locales";
import { cx } from "@/lib/cx";
import type { RatingView } from "./home-view";
import styles from "./reviews.module.css";

type Testimonial = SettingValues["home.testimonials"]["items"][number];

/** الآراء التي تُعرض: ظاهرة وبموافقة صاحبها المسجَّلة (الشرط يُفرض عند الحفظ والنشر، ويُعاد هنا). */
export function shownTestimonials(setting: SettingValues["home.testimonials"]): Testimonial[] {
  return setting.items.filter((item) => item.visible && item.consent);
}

function Rating({
  rating,
  dictionary,
}: {
  readonly rating: RatingView;
  readonly dictionary: Dictionary;
}) {
  const { reviews } = dictionary;
  return (
    <div className={styles.rating} {...revealProps("fade-up")} data-testid="rating-badge">
      <p className={cx("accent-text", styles.ratingValue)}>{rating.value}</p>
      <div>
        <p className={styles.ratingLabel}>{reviews.ratingLabel}</p>
        <p>{rating.count}</p>
        <p className={styles.ratingSource}>{rating.source}</p>
      </div>
    </div>
  );
}

function Review({
  review,
  locale,
  dictionary,
}: {
  readonly review: Testimonial;
  readonly locale: Locale;
  readonly dictionary: Dictionary;
}) {
  const lang = textLocale(review.quote, locale);
  return (
    <li className={styles.card}>
      <blockquote lang={lang} dir={lang === "ar" ? "rtl" : "ltr"} className={styles.quote}>
        <p>{localizedText(review.quote, locale)}</p>
      </blockquote>
      <p className={styles.author}>
        {review.author === "" ? null : <bdi>{review.author}</bdi>}
        <span>{dictionary.reviews.sources[review.source]}</span>
      </p>
    </li>
  );
}

interface ReviewsProps {
  readonly locale: Locale;
  readonly dictionary: Dictionary;
  readonly rating: RatingView | null;
  readonly testimonials: SettingValues["home.testimonials"];
}

/**
 * تقييم Google وآراء الأعضاء من اللوحة (`club.rating` و`home.testimonials`): الشارة بمصدرها وتاريخها،
 * والآراء بموافقة أصحابها. القسم لا يُرسم ما دام فارغًا: لا رقم بلا تاريخ ولا رأي بلا موافقة.
 */
export function Reviews({ locale, dictionary, rating, testimonials }: ReviewsProps) {
  const { reviews } = dictionary;
  const shown = shownTestimonials(testimonials);
  if (rating === null && shown.length === 0) {
    return null;
  }
  return (
    <section id="reviews" className={cx("section", "section-alt")} aria-labelledby="reviews-title">
      <div className="container">
        <SectionHead
          id="reviews-title"
          eyebrow={reviews.eyebrow}
          title={reviews.title}
          lead={reviews.lead}
        />
        {rating === null ? null : <Rating rating={rating} dictionary={dictionary} />}
        {shown.length === 0 ? null : (
          <ul className={styles.grid} {...revealProps("stagger")}>
            {shown.map((review) => (
              <Review
                key={review.quote.ar}
                review={review}
                locale={locale}
                dictionary={dictionary}
              />
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
