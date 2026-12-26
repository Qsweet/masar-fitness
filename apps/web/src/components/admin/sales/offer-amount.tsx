import type { Money } from "@masar/domain";
import type { AdminOfferView } from "@/server/admin/sales/listing-view";
import { Amount } from "./order-parts";
import styles from "./sales.module.css";

/**
 * السعر مع عرض تلقائي سارٍ (القرار 167): سعر القائمة مشطوبًا بالأحمر ثم المحصَّل، وتحته اسم العرض ونهايته.
 * بلا عرض: السعر وحده.
 */
export function OfferAmount({
  value,
  offer,
}: {
  readonly value: Money;
  readonly offer: AdminOfferView | undefined;
}) {
  if (offer === undefined) {
    return <Amount value={value} />;
  }
  return (
    <span data-testid="offer-amount">
      <span className="sr-only">{offer.labels.before} </span>
      <del className={styles.wasPrice}>
        <Amount value={offer.listPrice} />
      </del>{" "}
      <span className="sr-only">{offer.labels.now} </span>
      <Amount value={offer.price} />
      <span className={styles.sub}>{offer.name}</span>
      <span className={styles.sub}>{offer.ends}</span>
    </span>
  );
}
