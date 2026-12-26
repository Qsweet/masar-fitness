"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type RefObject } from "react";
import { pageClock } from "@/components/offers/countdown-clock";
import { authoritativeNow, type OfferExpiryView } from "./plan-offer";
import styles from "./plan-offer.module.css";

/** مهلة قبل طلب بيانات الخادم بعد الصفر: ساعة الخادم هي الحكم، وتقديرنا لها لا يسبقها إلا بجزء من الثانية. */
const REFRESH_DELAY_MS = 1_500;
/**
 * نهايات طُلبت بيانات الخادم لأجلها: طلب واحد لكل نهاية مهما تعددت الأسطح، فساعة زائر متقدمة تُخفي العرض
 * مبكرًا (الاتجاه الآمن) ولا تدور في حلقة تحديث حتى يلحق بها الخادم.
 */
const refreshed = new Set<number>();

/**
 * انتهاء العرض على كل سطح يعرض سعرًا مشطوبًا له نهاية (القرار 167). «الآن» ساعة الخادم لا ساعة الجهاز:
 * لحظة رسم الخادم مضافًا إليها ما مضى منذ الترطيب بساعة رتيبة، ولا تقل عن ساعة الجهاز؛ فساعة متأخرة
 * لا تمدّ العرض. عند النهاية يُعلَّم أقرب نطاق منتهيًا (CSS يخفي المشطوب والمخفَّض ويُظهر سعر القائمة) ثم
 * تُطلب بيانات الخادم مرة. يرجع المتبقي بالملي ثانية، أو `null` قبل الترطيب (وبلا JavaScript).
 */
export function useOfferExpiry(
  root: RefObject<HTMLElement | null>,
  { endsAtMs, renderedAtMs }: OfferExpiryView,
): number | null {
  const router = useRouter();
  const [left, setLeft] = useState<number | null>(null);
  useEffect(() => {
    const hydratedAt = performance.now();
    return pageClock().subscribe(() => {
      const now = authoritativeNow(renderedAtMs, Date.now(), performance.now() - hydratedAt);
      setLeft(Math.max(0, endsAtMs - now));
    }, renderedAtMs);
  }, [endsAtMs, renderedAtMs]);
  const ended = left === 0;
  useEffect(() => {
    const scope = root.current?.closest(`.${styles.scope ?? ""}`);
    if (!ended || scope === null || scope === undefined) {
      return undefined;
    }
    scope.setAttribute("data-ended", "");
    if (refreshed.has(endsAtMs)) {
      return undefined;
    }
    const refresh = window.setTimeout(() => {
      refreshed.add(endsAtMs);
      router.refresh();
    }, REFRESH_DELAY_MS);
    return () => {
      window.clearTimeout(refresh);
    };
  }, [ended, endsAtMs, root, router]);
  return left;
}

/**
 * الانتهاء بلا عدّاد ظاهر: للسلة وجدول المقارنة وتوصية المقال، حيث يُعرض السعر المشطوب بلا خانات وقت.
 * عنصر مخفي داخل نطاق العرض يكفي ليعود سعر القائمة عند النهاية والصفحة مفتوحة.
 */
export function OfferExpiry({ view }: { readonly view: OfferExpiryView }) {
  const root = useRef<HTMLSpanElement>(null);
  useOfferExpiry(root, view);
  return <span ref={root} hidden data-offer-expiry />;
}
