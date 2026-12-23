import type { Money } from "@masar/domain";
import type { ReactNode } from "react";
import { moneyParts } from "@/i18n/format";
import styles from "./stats.module.css";

interface StatGridProps {
  /** اسم المجموعة لقارئ الشاشة. */
  readonly label: string;
  readonly children: ReactNode;
}

/** شبكة بلاطات أرقام فوق قائمة: عمودان على الهاتف وأربعة من 64rem. قائمة وصف حقيقية (`dl`). */
export function StatGrid({ label, children }: StatGridProps) {
  return (
    <dl className={styles.grid} aria-label={label}>
      {children}
    </dl>
  );
}

interface StatProps {
  readonly label: string;
  /** الرقم منسَّقًا (`formatNumber`)، أو `—` حين لا قيمة. */
  readonly value: string;
  /** وحدة بوزن أخف بعد الرقم («ر.س»، «‎/100‎»). */
  readonly unit?: string | undefined;
  /** سطر سياق تحت الرقم: لا رقم بلا مقارنة أو مصدر (ADMIN_REDESIGN §2). */
  readonly hint?: string | undefined;
}

export function Stat({ label, value, unit, hint }: StatProps) {
  return (
    <div className={styles.stat}>
      <dt className={styles.label}>{label}</dt>
      <dd className={styles.value}>
        <bdi>{value}</bdi>
        {unit === undefined ? null : <span className={styles.unit}>{unit}</span>}
      </dd>
      {hint === undefined ? null : <dd className={styles.hint}>{hint}</dd>}
    </div>
  );
}

/** بلاطة مبلغ: الرقم معزول الاتجاه ووحدته بوزن أخف، من `Money` وحده (لا قسمة في الواجهة). */
export function MoneyStat({
  value,
  ...rest
}: Omit<StatProps, "value" | "unit"> & { readonly value: Money }) {
  const { amount, unit } = moneyParts(value, "ar");
  return <Stat {...rest} value={amount} unit={unit} />;
}
