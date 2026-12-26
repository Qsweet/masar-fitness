"use client";

import { countdownParts, type CountdownParts } from "@masar/domain";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { pageClock } from "@/components/offers/countdown-clock";
import { cx } from "@/lib/cx";
import { remainingText, timerUnits, type OfferTimerView } from "./plan-offer";
import styles from "./plan-offer.module.css";

const PAD = 2;
/** مهلة قبل طلب بيانات الخادم بعد الصفر: ساعة الخادم هي الحكم، وقد تسبقها ساعة الزائر بجزء من الثانية. */
const REFRESH_DELAY_MS = 1_500;

interface Tick {
  readonly parts: CountdownParts;
  readonly ended: boolean;
}

/**
 * عدّاد نهاية العرض التلقائي (القرار 166). الخادم يرسم تاريخ النهاية والمتبقي لحظة الطلب (يعمل بلا
 * JavaScript وبلا فرق ترطيب)، والمتصفح يكمل بمؤقت الصفحة الواحد (ثانية، يتوقف والتبويب مخفي، يُلغى عند
 * الإزالة) مصحَّحًا بلحظة الخادم. `role="timer"` بلا إعلان حي، وتسميته المقروءة تتغير مرة في الدقيقة
 * على الأكثر. عند الصفر يُعلَّم النطاق منتهيًا (CSS يخفي المشطوب والمخفَّض ويُظهر سعر القائمة) وتُطلب
 * بيانات الخادم؛ الخادم هو المرجع والسلة تعيد التسعير في كل حال.
 */
export function OfferTimer({
  view,
  className,
}: {
  readonly view: OfferTimerView;
  readonly className?: string | undefined;
}) {
  const root = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const [tick, setTick] = useState<Tick>({ parts: view.initial, ended: false });
  useEffect(
    () =>
      pageClock().subscribe((nowMs) => {
        const left = Math.max(0, view.endsAtMs - nowMs);
        setTick({ parts: countdownParts(left), ended: left === 0 });
      }, view.renderedAtMs),
    [view.endsAtMs, view.renderedAtMs],
  );
  useEffect(() => {
    const scope = root.current?.closest(`.${styles.scope ?? ""}`);
    if (!tick.ended || scope === null || scope === undefined) {
      return undefined;
    }
    scope.setAttribute("data-ended", "");
    const refresh = window.setTimeout(() => {
      router.refresh();
    }, REFRESH_DELAY_MS);
    return () => {
      window.clearTimeout(refresh);
      scope.removeAttribute("data-ended");
    };
  }, [tick.ended, router]);
  return (
    <div ref={root} className={cx(styles.timer, styles.onlyOffer, className)} data-offer-timer>
      <div
        className={styles.units}
        role="timer"
        aria-live="off"
        aria-label={`${view.labels.remaining}: ${remainingText(tick.parts, view.labels, view.locale)}`}
      >
        {timerUnits(tick.parts).map((unit) => (
          <span key={unit} className={styles.unit} aria-hidden="true">
            <bdi className={styles.value} data-unit={unit}>
              {String(tick.parts[unit]).padStart(PAD, "0")}
            </bdi>
            <span className={styles.unitLabel}>{view.labels.units[unit]}</span>
          </span>
        ))}
      </div>
      <p>{view.endsText}</p>
    </div>
  );
}
