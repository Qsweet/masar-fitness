import type { MoneyParts } from "@/i18n/format";
import { cx } from "@/lib/cx";
import styles from "./price.module.css";

interface PriceProps {
  readonly parts: MoneyParts;
  readonly className?: string | undefined;
  readonly unitClassName?: string | undefined;
}

/** رمز العملة، واسمها لقارئ الشاشة. */
export function CurrencyUnit({
  parts,
  className,
}: {
  readonly parts: MoneyParts;
  readonly className?: string | undefined;
}) {
  return (
    <span role="img" aria-label={parts.unitName} className={className}>
      {parts.unit}
    </span>
  );
}

/**
 * المبلغ ووحدته لا ينفصلان على سطرين، والرقم معزول الاتجاه حتى لا ينقلب داخل نص عربي. الغلاف `rtl` في
 * اللغتين: الرمز يسار الرقم دائمًا (دليل البنك المركزي السعودي)، وترتيب القراءة «699 ريال».
 */
export function Price({ parts, className, unitClassName }: PriceProps) {
  return (
    <span dir="rtl" className={cx(styles.price, className)}>
      <bdi>{parts.amount}</bdi> <CurrencyUnit parts={parts} className={unitClassName} />
    </span>
  );
}
