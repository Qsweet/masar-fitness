import { cx } from "@/lib/cx";
import type { PaymentPoint } from "./direct-view";
import styles from "./payment-track.module.css";

/** فوق هذا العدد لا يسع الهاتف مبلغًا تحت كل دفعة: يُكتب أولها وآخرها وحدهما. */
const MAX_LABELLED = 5;
/** تُرسم الشَّرطات واحدة بعد الأخرى. */
const STEP_MS = 30;

interface PaymentTrackProps {
  readonly points: readonly PaymentPoint[];
  /** الشريط كاملًا منطوقًا: «4 دفعات، آخرها بعد 90 يومًا» */
  readonly label: string;
}

/**
 * الدفعات على خط المضمار المتقطع في الشعار: شَرطة لكل دفعة بترتيبها، والمدفوعة اليوم صفراء عريضة.
 * للعين (`role="img"`)، والمبالغ والمواعيد مكتوبة نصًا بجانبه.
 */
export function PaymentTrack({ points, label }: PaymentTrackProps) {
  const dense = points.length > MAX_LABELLED;
  const last = points.length - 1;
  return (
    <div className={cx(styles.track, dense && styles.dense)} role="img" aria-label={label}>
      {points.map(({ sequence, amount, when }, index) => (
        <span key={sequence} className={styles.point}>
          <span
            className={styles.dash}
            style={{ animationDelay: `${String(index * STEP_MS)}ms` }}
          />
          {dense && index !== 0 && index !== last ? null : (
            <span className={styles.caption}>
              <strong>{amount}</strong>
              {when}
            </span>
          )}
        </span>
      ))}
    </div>
  );
}
