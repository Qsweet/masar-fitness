import Link from "next/link";
import { OfferExpiry } from "@/components/plans/offer-expiry";
import { PurchaseButton } from "@/components/plans/purchase-button";
import { BasePrice, NowLabel, WasPrice, offerScope } from "@/components/plans/was-price";
import { buttonClass } from "@/components/ui/button-link";
import { Icon } from "@/components/ui/icon";
import { Price } from "@/components/ui/price";
import { ACCOUNT_PATH } from "@/config/routes";
import type { Dictionary } from "@/i18n/dictionaries";
import { fillNodes } from "@/i18n/fill";
import { localizedPath, type Locale } from "@/i18n/locales";
import { cx } from "@/lib/cx";
import type { PackageCardView } from "./package-view";
import styles from "./services.module.css";

type OfferText = Dictionary["serviceSales"]["offer"];

interface CardProps {
  readonly card: PackageCardView;
  readonly text: OfferText;
  readonly locale: Locale;
}

/** سعر الأعضاء: رابط الدخول للزائر، وسعر العضو المثبت، أو شرطه لمن دخل بلا اشتراك ساري. */
function MemberLine({ card, text, locale }: CardProps) {
  const { member } = card;
  if (member === null) {
    return null;
  }
  if (member.kind === "yours") {
    return (
      <p className={styles.member} data-testid="member-price">
        {text.member.yours}: <Price parts={member.price} />
      </p>
    );
  }
  const link = (
    <Link key="link" href={localizedPath(locale, ACCOUNT_PATH)} prefetch={false}>
      {text.member.signIn}
    </Link>
  );
  return (
    <p className={styles.member} data-testid="member-price">
      {member.kind === "sign_in" ? <span>{fillNodes(text.member.guest, { link })}</span> : null}
      <small>{text.member.condition}</small>
    </p>
  );
}

function PackageCard(props: CardProps) {
  const { card, text, locale } = props;
  const titleId = `package-${card.slug}`;
  return (
    <article
      className={cx(styles.card, card.offer !== undefined && offerScope)}
      aria-labelledby={titleId}
      data-package={card.slug}
    >
      <h3 id={titleId} className={styles.name}>
        {card.name}
      </h3>
      {card.summary === "" ? null : <p className={styles.muted}>{card.summary}</p>}
      <ul className={styles.terms}>
        {card.terms.map((term) => (
          <li key={term}>
            <Icon name="check" />
            <span>{term}</span>
          </li>
        ))}
      </ul>
      <div className={styles.deal}>
        {card.offer === undefined ? null : <WasPrice offer={card.offer} />}
        <p className={styles.price}>
          <NowLabel offer={card.offer} />
          <Price parts={card.price} />
        </p>
        {card.offer === undefined ? null : (
          <BasePrice offer={card.offer} className={styles.price} />
        )}
        <p className={styles.muted}>{text.vat}</p>
        {card.offer?.timer === undefined ? null : <OfferExpiry view={card.offer.timer} />}
        <MemberLine {...props} />
        <PurchaseButton
          purchase={{ kind: "cart", slug: card.slug, locale }}
          className={buttonClass("primary", true)}
        >
          {text.choose}
          <span className="sr-only"> {card.name}</span>
          <Icon name="arrow" />
        </PurchaseButton>
      </div>
    </article>
  );
}

/** باقات البرنامج المعروضة للبيع من الموقع. */
export function ServicePackages({
  cards,
  text,
  locale,
}: {
  readonly cards: readonly PackageCardView[];
  readonly text: OfferText;
  readonly locale: Locale;
}) {
  return (
    <section
      id="packages"
      aria-labelledby="packages-title"
      className={styles.section}
      data-testid="service-packages"
    >
      <h2 id="packages-title">{text.title}</h2>
      <ul className={styles.grid}>
        {cards.map((card) => (
          <li key={card.slug}>
            <PackageCard card={card} text={text} locale={locale} />
          </li>
        ))}
      </ul>
    </section>
  );
}
