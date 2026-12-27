import { CurrencyUnit, Price as PriceText } from "@/components/ui/price";
import { PurchaseButton } from "@/components/plans/purchase-button";
import { buttonClass } from "@/components/ui/button-link";
import { Icon } from "@/components/ui/icon";
import { MediaPicture } from "@/components/ui/media-picture";
import type { Dictionary } from "@/i18n/dictionaries";
import { cx } from "@/lib/cx";
import { OfferCountdown, type CountdownLabels } from "./offer-countdown";
import type { OfferCountdownView, OfferPriceView, ShowcaseOfferView } from "./offer-view";
import styles from "./offer-card.module.css";

type OfferLabels = Dictionary["offers"];

export function countdownLabels(labels: OfferLabels): CountdownLabels {
  return {
    remaining: labels.remaining,
    units: labels.units,
    endsToday: labels.endsToday,
    endsTomorrow: labels.endsTomorrow,
    ended: labels.ended,
  };
}

function Price({
  price,
  labels,
}: {
  readonly price: OfferPriceView;
  readonly labels: OfferLabels;
}) {
  return (
    <div className={styles.price} data-testid="offer-price">
      <p className={styles.amount} dir="rtl">
        <span className={styles.number}>{price.total.amount}</span>
        <CurrencyUnit parts={price.total} className={styles.currency} />
      </p>
      {price.was === undefined ? null : (
        <p className={styles.was}>
          {labels.was}{" "}
          <del>
            <PriceText parts={price.was} />
          </del>
        </p>
      )}
      <p className={styles.vat}>{labels.vat}</p>
    </div>
  );
}

function Head({ offer, titleId }: { readonly offer: ShowcaseOfferView; readonly titleId: string }) {
  return (
    <div className={styles.head}>
      {offer.badge === "" ? null : (
        <p className={styles.badge}>
          <Icon name="sparkle" />
          {offer.badge}
        </p>
      )}
      <h3 id={titleId} className={styles.title}>
        {offer.title}
      </h3>
      {offer.description === "" ? null : <p className={styles.description}>{offer.description}</p>}
    </div>
  );
}

function Timing({
  countdown,
  labels,
}: {
  readonly countdown: OfferCountdownView;
  readonly labels: OfferLabels;
}) {
  return (
    <div className={styles.timing}>
      <OfferCountdown view={countdown} labels={countdownLabels(labels)} />
      <p className={styles.ends}>
        <Icon name="clock" />
        <span>
          {countdown.endsText} <span className={styles.zone}>({countdown.zoneNote})</span>
        </span>
      </p>
    </div>
  );
}

interface OfferCardProps {
  readonly offer: ShowcaseOfferView;
  readonly labels: OfferLabels;
  /** العرض الوحيد: بطاقة عريضة بعمودين على الشاشة الواسعة. */
  readonly featured?: boolean;
}

/**
 * بطاقة عرض (القرار 117): الشارة والعنوان والوصف، ثم كتلة السعر (الإجمالي بخط الهوية، والأصلي مشطوبًا،
 * وللشخص)، ثم العدّاد ونص النهاية الثابت، ثم زر واحد قوي. كل نص من اللوحة أو القاموس.
 */
export function OfferCard({ offer, labels, featured = false }: OfferCardProps) {
  const titleId = `offer-${offer.id}-title`;
  const whatsapp = offer.action.purchase.kind === "whatsapp";
  return (
    <article
      className={cx(
        styles.card,
        featured && styles.featured,
        offer.image !== null && styles.withImage,
      )}
      aria-labelledby={titleId}
      data-offer
      data-testid="offer-card"
    >
      {offer.image === null ? null : (
        <div className={styles.media}>
          <MediaPicture
            image={offer.image}
            sizes={featured ? "(min-width: 56rem) 32rem, 100vw" : "(min-width: 48rem) 26rem, 85vw"}
            alt=""
            loading="lazy"
            className={styles.image}
          />
        </div>
      )}
      <div className={styles.body}>
        <Head offer={offer} titleId={titleId} />
        <div className={styles.deal}>
          {offer.price === null ? null : <Price price={offer.price} labels={labels} />}
          {offer.countdown === null ? null : <Timing countdown={offer.countdown} labels={labels} />}
          <div className={styles.action}>
            <PurchaseButton
              purchase={offer.action.purchase}
              className={buttonClass(whatsapp ? "whatsapp" : "primary", true)}
            >
              {whatsapp ? <Icon name="whatsapp" /> : <Icon name="arrow" />}
              {offer.action.label}
            </PurchaseButton>
          </div>
        </div>
      </div>
    </article>
  );
}
