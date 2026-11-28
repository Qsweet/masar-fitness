import { revealProps } from "@/components/motion/reveal-props";
import { Icon } from "@/components/ui/icon";
import { SectionHead } from "@/components/ui/section-head";
import type { Dictionary } from "@/i18n/dictionaries";
import { cx } from "@/lib/cx";
import { OfferCard } from "./offer-card";
import type { ShowcaseOfferView } from "./offer-view";
import styles from "./showcase.module.css";

export const OFFERS_ID = "offers";

/**
 * قسم العروض (القرار 117) في صفحة الاشتراكات وفي الرئيسية حين يظهر قسمها: لا يُرسم بلا عرض سارٍ.
 * عرض واحد بطاقة عريضة؛ وأكثر شبكة على الشاشة الواسعة وشريط تمرير أفقي بالتقاط على الهاتف، تبدو
 * حافة البطاقة التالية منه ومعها سطر «اسحب».
 */
export function OffersShowcase({
  offers,
  dictionary,
}: {
  readonly offers: readonly ShowcaseOfferView[];
  readonly dictionary: Dictionary;
}) {
  const labels = dictionary.offers;
  const [first] = offers;
  if (first === undefined) {
    return null;
  }
  return (
    <section
      id={OFFERS_ID}
      aria-labelledby="offers-title"
      className={cx("section", styles.section)}
      data-testid="offers"
      data-count={offers.length}
    >
      <div className="container">
        <SectionHead
          id="offers-title"
          eyebrow={labels.eyebrow}
          title={labels.title}
          lead={labels.lead}
        />
        {offers.length === 1 ? (
          <div className={styles.single} {...revealProps("fade-up")}>
            <OfferCard offer={first} labels={labels} featured />
          </div>
        ) : (
          <>
            <ul
              className={styles.rail}
              aria-label={labels.railLabel}
              data-testid="offers-rail"
              {...revealProps("stagger")}
            >
              {offers.map((offer) => (
                <li key={offer.id} className={styles.slide}>
                  <OfferCard offer={offer} labels={labels} />
                </li>
              ))}
            </ul>
            <p className={styles.swipe} aria-hidden="true">
              <Icon name="arrow" />
              {labels.swipe}
            </p>
          </>
        )}
      </div>
    </section>
  );
}
