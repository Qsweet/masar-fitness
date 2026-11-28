import { COUNT_UP_ATTRIBUTE } from "./count-up";
import { REVEAL_ATTRIBUTE } from "./reveal-props";

/**
 * الظهور عند التمرير (القرار S11): مراقب تقاطع واحد للصفحة كلها، مرة واحدة لكل عنصر. الحالة سمة على
 * العنصر (`data-reveal-state`)، والحركة نفسها في CSS (`motion.css`): الشفافية والإزاحة وحدهما.
 *
 * الأمان: HTML الخادم بلا أي حالة، فكل شيء ظاهر بلا JavaScript وللزواحف. هذه الوحدة تُخفي فقط ما هو
 * **تحت** الشاشة لحظة تشغيلها (`pending`)، وما في الشاشة أو فوقها يبقى ظاهرًا بلا حركة: لا وميض، ولا
 * تأخير لما فوق الطيّة. ومع «تقليل الحركة» لا تفعل شيئًا إطلاقًا.
 */
export const STATE_ATTRIBUTE = "data-reveal-state";
const PENDING = "pending";
const SHOWN = "shown";
/** يبدأ الظهور حين يدخل من العنصر جزء صغير، وقبل حافة الشاشة السفلى بقليل. */
const ROOT_MARGIN = "0px 0px -10% 0px";
const THRESHOLD = 0.1;

export interface RevealEnvironment {
  readonly reducedMotion: boolean;
  readonly viewportHeight: number;
  readonly createObserver: (
    callback: (entries: readonly IntersectionObserverEntry[]) => void,
    options: IntersectionObserverInit,
  ) => Pick<IntersectionObserver, "observe" | "unobserve" | "disconnect">;
  /** يُستدعى مرة حين يدخل رقم عدّاد الشاشة */
  readonly onCountUp: (element: Element) => void;
}

function isBelowViewport(element: Element, viewportHeight: number): boolean {
  return element.getBoundingClientRect().top >= viewportHeight;
}

/**
 * يبدأ المراقبة داخل الجذر ويرجع دالة الإيقاف. العناصر التي سبق أن أخذت حالة (تنقل داخل التطبيق يعيد
 * التشغيل) لا تُمس.
 */
export function startReveal(root: ParentNode, environment: RevealEnvironment): () => void {
  if (environment.reducedMotion) {
    return () => undefined;
  }
  const observer = environment.createObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) {
          continue;
        }
        observer.unobserve(entry.target);
        if (entry.target.hasAttribute(COUNT_UP_ATTRIBUTE)) {
          environment.onCountUp(entry.target);
        } else {
          entry.target.setAttribute(STATE_ATTRIBUTE, SHOWN);
        }
      }
    },
    { rootMargin: ROOT_MARGIN, threshold: THRESHOLD },
  );
  const fresh = `[${REVEAL_ATTRIBUTE}]:not([${STATE_ATTRIBUTE}])`;
  for (const element of root.querySelectorAll(fresh)) {
    if (isBelowViewport(element, environment.viewportHeight)) {
      element.setAttribute(STATE_ATTRIBUTE, PENDING);
      observer.observe(element);
    } else {
      element.setAttribute(STATE_ATTRIBUTE, SHOWN);
    }
  }
  for (const element of root.querySelectorAll(`[${COUNT_UP_ATTRIBUTE}]`)) {
    if (isBelowViewport(element, environment.viewportHeight)) {
      observer.observe(element);
    }
  }
  return () => {
    observer.disconnect();
  };
}
