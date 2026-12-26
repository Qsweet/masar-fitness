import { Price } from "@/components/ui/price";
import { cx } from "@/lib/cx";
import type { PlanOfferView } from "./plan-offer";
import styles from "./plan-offer.module.css";

/** أصناف نطاق العرض: الحاوية التي يُعلَّم عليها انتهاء العرض، وما يظهر فيها أثناءه وحده. */
export const offerScope = styles.scope;
export const offerOnly = styles.onlyOffer;

/** `offerOnly` حين يوجد عرض، وإلا لا صنف: السطر المشتق من السعر المخفَّض يختفي بانتهاء العرض. */
export function derivedClass(offer: PlanOfferView | undefined): string | undefined {
  return offer === undefined ? undefined : styles.onlyOffer;
}

/**
 * سعر القائمة مشطوبًا قبل السعر المحصَّل: «بدل ~~1,499 ر.س~~». قارئ الشاشة يسمع «السعر قبل الخصم 1,499
 * ر.س» (كثير من القارئات لا تنطق `<del>`)، و«بدل» الظاهرة مخفية عنه.
 */
export function WasPrice({
  offer,
  className,
}: {
  readonly offer: PlanOfferView;
  readonly className?: string | undefined;
}) {
  return (
    <p className={cx(styles.was, styles.onlyOffer, className)} data-testid="was-price">
      <span className="sr-only">{offer.labels.before} </span>
      <span aria-hidden="true">{offer.labels.was} </span>
      <del>
        <Price parts={offer.listPrice} />
      </del>
    </p>
  );
}

/** «السعر الآن» لقارئ الشاشة قبل السعر المحصَّل؛ لا شيء بلا عرض. */
export function NowLabel({ offer }: { readonly offer: PlanOfferView | undefined }) {
  return offer === undefined ? null : <span className="sr-only">{offer.labels.now} </span>;
}

/**
 * سعر القائمة بديلًا مخفيًا: يظهر مكان السعر المخفَّض حين ينتهي العرض والصفحة مفتوحة، فلا يرى الزائر
 * خصمًا لن تعطيه السلة ولو تأخر تحديث الصفحة.
 */
export function BasePrice({
  offer,
  className,
  unitClassName,
}: {
  readonly offer: PlanOfferView;
  readonly className?: string | undefined;
  readonly unitClassName?: string | undefined;
}) {
  return (
    <p className={cx(className, styles.base)} data-testid="base-price">
      <Price parts={offer.listPrice} unitClassName={unitClassName} />
    </p>
  );
}
