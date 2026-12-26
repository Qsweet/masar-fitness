import { Fragment } from "react";
import { RatingLine } from "@/components/rating-line/rating-line";
import { buttonClass } from "@/components/ui/button-link";
import { Icon } from "@/components/ui/icon";
import { Price } from "@/components/ui/price";
import { HERO_VIDEO } from "@/config/media";
import type { RatingLineView } from "@/content/site/rating-line";
import { cx } from "@/lib/cx";
import type { Dictionary } from "@/i18n/dictionaries";
import { fillNodes } from "@/i18n/fill";
import type { MoneyParts } from "@/i18n/format";
import { BackgroundVideo } from "./background-video";
import { HeroPoster } from "./hero-poster";
import styles from "./hero.module.css";
import motion from "./hero-motion.module.css";

/** معرّف الواجهة. */
const HERO_ID = "top";
/** القسم التالي الذي ينزل إليه مؤشر التمرير */
export const HIGHLIGHTS_ID = "highlights";

/**
 * الواجهة الرئيسية بتصميم Obsidian & Gold: لقطات حقيقية من النادي خلف تظليل أسود، وسطر يسمّي النادي
 * والمدينة، والعنوان بالأبيض والذهبي، وفعل واحد: اكتشف العضويات، وتحته أقل سعر معروض (القرار 175).
 * الصورة الثابتة هي عنصر LCP وتُحمَّل أولًا؛ الفيديو يُركَّب فوقها بعد التحميل (القرار 154). وتحتهما
 * سطر تقييم Google حين يفعّله المالك (القرار 165).
 */
export function Hero({
  dictionary,
  fromPrice,
  rating,
}: {
  readonly dictionary: Dictionary;
  /** أقل سعر معروض الآن من الكتالوج؛ غائب بلا اشتراك معروض. */
  readonly fromPrice: MoneyParts | undefined;
  readonly rating: RatingLineView | null;
}) {
  const { hero } = dictionary;
  return (
    <section id={HERO_ID} className={styles.hero} data-surface="dark" aria-labelledby="hero-title">
      <HeroPoster video={HERO_VIDEO} />
      <BackgroundVideo video={HERO_VIDEO} labels={hero} />
      <div className={styles.scrim} aria-hidden="true" />
      <div className={cx("container", styles.inner)}>
        <p className={cx(styles.place, motion.place)}>{hero.place}</p>
        <h1 id="hero-title" className={cx(styles.title, motion.title)}>
          <span>{hero.title}</span> <span className={styles.slogan}>{hero.slogan}</span>
        </h1>
        <p className={cx(styles.lead, motion.lead)}>{hero.lead}</p>
        <div className={cx(styles.actions, motion.actions)}>
          <a href="#plans" className={buttonClass("primary")}>
            {hero.action}
            <Icon name="arrow" />
          </a>
        </div>
        {fromPrice === undefined ? null : (
          <p className={cx(styles.from, motion.trust)} data-testid="hero-from-price">
            {fillNodes(hero.fromPrice, {
              price: <Price parts={fromPrice} className={styles.fromPrice} />,
            }).map((node, index) => (
              <Fragment key={index}>{node}</Fragment>
            ))}
          </p>
        )}
        <RatingLine line={rating} className={cx(styles.trust, motion.trust)} />
      </div>
      <a href={`#${HIGHLIGHTS_ID}`} className={cx(styles.scroll, motion.scroll)}>
        <span>{hero.scroll}</span>
        <Icon name="down" />
      </a>
    </section>
  );
}
