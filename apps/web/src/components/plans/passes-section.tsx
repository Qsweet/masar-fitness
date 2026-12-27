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
import { BasePrice, derivedClass, NowLabel, offerScope, WasPrice } from "./was-price";

type PlanLabels = Dictionary["plan"];

interface PassesSectionProps {
  readonly passes: readonly PassView[];
  readonly dictionary: Dictionary;
}

/** جسم التذكرة: الاسم، والصلاحية، وما توفّره، ثم المرافق مرة واحدة. */
function PassBody({ pass, includes }: { readonly pass: PassView; readonly includes: string }) {
  const { value } = pass;
  return (
    <div className={styles.body}>
      <div className={styles.head}>
        <h3 className={styles.name}>{pass.name}</h3>
        {pass.durationText === pass.name || pass.validityText !== undefined ? null : (
          <p className={styles.validity}>{pass.durationText}</p>
        )}
        {pass.validityText === undefined ? null : (
          <p className={styles.validity} data-testid="pass-validity">
            {pass.validityText}
          </p>
        )}
      </div>
      {value === undefined ? null : (
        <p className={cx(styles.value, derivedClass(pass.offer))} data-testid="pass-value">
          <strong>{value.savingText}</strong> {value.againstText}
        </p>
      )}
      {pass.note === undefined ? null : <p className={styles.note}>{pass.note}</p>}
      {pass.facilities.length === 0 ? null : (
        <ul className={styles.facilities} aria-label={includes}>
          {pass.facilities.map(({ label, icon }) => (
            <li key={label}>
              <Icon name={icon} className={styles.glyph} />
              {label}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** كعب التذكرة بعد خط الثقوب: السعر (وقبله المشطوب حين يسري عرض)، ونصيب اليوم، والشراء. */
function PassStub({ pass, labels }: { readonly pass: PassView; readonly labels: PlanLabels }) {
  const { offer, value, featured } = pass;
  return (
    <div className={styles.stub}>
      <div className={styles.prices}>
        {offer === undefined ? null : <WasPrice offer={offer} />}
        <p className={cx(styles.price, derivedClass(offer))}>
          <NowLabel offer={offer} />
          <Price parts={pass.price} unitClassName={styles.unit} />
        </p>
        {offer === undefined ? null : (
          <BasePrice offer={offer} className={styles.price} unitClassName={styles.unit} />
        )}
        {value === undefined ? null : (
          <p className={cx(styles.perDay, derivedClass(offer))}>{value.perDayText}</p>
        )}
        {offer?.timer === undefined ? null : <OfferExpiry view={offer.timer} />}
      </div>
      <PurchaseButton
        purchase={pass.purchase}
        className={cx(
          buttonClass(featured ? "primary" : "outline"),
          styles.buy,
          !featured && styles.quiet,
        )}
      >
        <span>
          {pass.purchase.kind === "whatsapp" ? labels.buyWhatsapp : labels.buyOnline}
          <span className="sr-only">: {pass.name}</span>
        </span>
        <Icon name="arrow" />
      </PurchaseButton>
    </div>
  );
}

function PassTicket({ pass, labels }: { readonly pass: PassView; readonly labels: PlanLabels }) {
  return (
    <article
      className={cx(
        styles.ticket,
        pass.featured && styles.featured,
        pass.offer !== undefined && offerScope,
      )}
      data-pass={pass.slug}
    >
      <PassBody pass={pass} includes={labels.passIncludes} />
      <PassStub pass={pass} labels={labels} />
    </article>
  );
}

/** تحت التذاكر: متى تبدأ (حين تكون القاعدة من يوم الدفع)، ولمن هي (لا يكشف شيئًا عن أي جوال). */
function PassNotes({
  starts,
  notice,
}: {
  readonly starts: string | undefined;
  readonly notice: string;
}) {
  return (
    <ul className={styles.notes}>
      {starts === undefined ? null : (
        <li>
          <Icon name="calendar" />
          {starts}
        </li>
      )}
      <li>
        <Icon name="user" />
        {notice}
      </li>
    </ul>
  );
}

/**
 * قسم تذاكر الدخول في صفحة الاشتراكات: يظهر فقط حين تُنشر تذكرة. كل سعر ومدة ومرفق من القاعدة، والبارزة
 * هي الأرخص لليوم بتوفير محسوب لا مكتوب (القرار 174).
 */
export function PassesSection({ passes, dictionary }: PassesSectionProps) {
  if (passes.length === 0) {
    return null;
  }
  const { memberships, plan: labels } = dictionary;
  const startsOnPayment = passes.every((pass) => pass.validityText !== undefined);
  return (
    <section
      id={PASSES_ANCHOR}
      aria-labelledby="passes-title"
      className={cx("section", styles.section)}
    >
      <div className="container">
        <SectionHead
          id="passes-title"
          title={memberships.passesTitle}
          lead={memberships.passesLead}
        />
        <ul className={styles.grid}>
          {passes.map((pass) => (
            <li key={pass.slug}>
              <PassTicket pass={pass} labels={labels} />
            </li>
          ))}
        </ul>
        <PassNotes
          starts={startsOnPayment ? labels.passStarts : undefined}
          notice={memberships.passesNotice}
        />
      </div>
    </section>
  );
}
