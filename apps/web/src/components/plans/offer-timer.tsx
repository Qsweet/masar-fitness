"use client";

import { countdownParts } from "@masar/domain";
import { useRef } from "react";
import { cx } from "@/lib/cx";
import { useOfferExpiry } from "./offer-expiry";
import { remainingText, timerUnits, type OfferTimerView } from "./plan-offer";
import styles from "./plan-offer.module.css";

const PAD = 2;

/**
 * عدّاد نهاية العرض التلقائي (القرار 167). الخادم يرسم سطر تاريخ النهاية وحده (يعمل بلا JavaScript وبلا
 * فرق ترطيب ولا أرقام مجمَّدة)، والخانات تظهر بعد الترطيب في مكان محجوز فلا يتحرك ما تحتها. المؤقت مؤقت
 * الصفحة الواحد (ثانية، يتوقف والتبويب مخفي، يُلغى عند الإزالة)، و«الآن» ساعة الخادم (`useOfferExpiry`).
 * `role="timer"` بلا إعلان حي، وتسميته المقروءة تتغير مرة في الدقيقة على الأكثر.
 */
export function OfferTimer({
  view,
  className,
}: {
  readonly view: OfferTimerView;
  readonly className?: string | undefined;
}) {
  const root = useRef<HTMLDivElement>(null);
  const left = useOfferExpiry(root, view);
  const parts = left === null ? null : countdownParts(left);
  return (
    <div ref={root} className={cx(styles.timer, styles.onlyOffer, className)} data-offer-timer>
      {parts === null ? (
        <div className={styles.units} />
      ) : (
        <div
          className={styles.units}
          role="timer"
          aria-live="off"
          aria-label={`${view.labels.remaining}: ${remainingText(parts, view.labels, view.locale)}`}
        >
          {timerUnits(parts).map((unit) => (
            <span key={unit} className={styles.unit} aria-hidden="true">
              <bdi className={styles.value} data-unit={unit}>
                {String(parts[unit]).padStart(PAD, "0")}
              </bdi>
              <span className={styles.unitLabel}>{view.labels.units[unit]}</span>
            </span>
          ))}
        </div>
      )}
      <p>{view.endsText}</p>
    </div>
  );
}
