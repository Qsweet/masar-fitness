import { OfferExpiry } from "@/components/plans/offer-expiry";
import { buttonClass } from "@/components/ui/button-link";
import { Icon } from "@/components/ui/icon";
import { Price } from "@/components/ui/price";
import { SectionHead } from "@/components/ui/section-head";
import type { Dictionary } from "@/i18n/dictionaries";
import { cx } from "@/lib/cx";
import { PASSES_ANCHOR, type PassView } from "./pass-view";
import styles from "./passes-section.module.css";
import { PurchaseButton } from "./purchase-button";
import { BasePrice, NowLabel, WasPrice, offerScope } from "./was-price";

interface PassesSectionProps {
  readonly passes: readonly PassView[];
  readonly dictionary: Dictionary;
}

/** الاسم، والمدة حين لا يقولها الاسم نفسه، وآخر يوم صالح. */
function PassHead({ pass }: { readonly pass: PassView }) {
  return (
    <>
      <h3 className={styles.name}>{pass.name}</h3>
      {pass.durationText === pass.name ? null : <p className={styles.term}>{pass.durationText}</p>}
      {pass.validityText === undefined ? null : (
        <p className={styles.validity} data-testid="pass-validity">
          {pass.validityText}
        </p>
      )}
    </>
  );
}

function PassCard({
  pass,
  dictionary,
}: { readonly pass: PassView } & Pick<PassesSectionProps, "dictionary">) {
  const viaWhatsapp = pass.purchase.kind === "whatsapp";
  const { plan: labels } = dictionary;
  return (
    <article
      className={cx(styles.card, pass.offer !== undefined && offerScope)}
      data-pass={pass.slug}
    >
      <PassHead pass={pass} />
      {pass.offer === undefined ? null : <WasPrice offer={pass.offer} />}
      <p className={styles.price}>
        <NowLabel offer={pass.offer} />
        <Price parts={pass.price} />
      </p>
      {pass.offer === undefined ? null : <BasePrice offer={pass.offer} className={styles.price} />}
      {pass.offer?.timer === undefined ? null : <OfferExpiry view={pass.offer.timer} />}
      {pass.summary === "" ? null : <p className={styles.summary}>{pass.summary}</p>}
      {pass.benefits.length === 0 ? null : (
        <ul className={styles.benefits}>
          {pass.benefits.map((benefit) => (
            <li key={benefit}>{benefit}</li>
          ))}
        </ul>
      )}
      <PurchaseButton
        purchase={pass.purchase}
        className={cx(buttonClass("outline", true), styles.buy)}
      >
        {viaWhatsapp ? labels.buyWhatsapp : labels.buyOnline}
        <Icon name="arrow" />
      </PurchaseButton>
    </article>
  );
}

/**
 * قسم تذاكر الدخول في صفحة الاشتراكات: يظهر فقط حين تُنشر تذكرة. السعر والمدة من القاعدة، وتحتها سطر
 * واحد للجميع بأن التذكرة لغير صاحب اشتراك حي (لا يكشف شيئًا عن أي جوال).
 */
export function PassesSection({ passes, dictionary }: PassesSectionProps) {
  if (passes.length === 0) {
    return null;
  }
  const { memberships } = dictionary;
  return (
    <section id={PASSES_ANCHOR} aria-labelledby="passes-title" className="section">
      <div className="container">
        <SectionHead id="passes-title" title={memberships.passesTitle} />
        <ul className={styles.grid}>
          {passes.map((pass) => (
            <li key={pass.slug}>
              <PassCard pass={pass} dictionary={dictionary} />
            </li>
          ))}
        </ul>
        <p className={styles.notice}>{memberships.passesNotice}</p>
      </div>
    </section>
  );
}
