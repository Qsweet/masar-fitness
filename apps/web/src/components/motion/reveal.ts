import { COUNT_UP_ATTRIBUTE } from "./count-up";
import { REVEAL_ATTRIBUTE } from "./reveal-props";

/**
 * الظهور عند التمرير (القرار 112): مراقب تقاطع واحد للصفحة كلها، مرة واحدة لكل عنصر. الحالة سمة على
 * العنصر (`data-reveal-state`)، والحركة نفسها في CSS (`motion.css`): الشفافية والإزاحة وحدهما.
 *
 * الحالات: `pending` مخفي ينتظر دخول الشاشة، `shown` يتحرك إلى الظهور (قاعدة الانتقال تنطبق فيه وحده)،
 * `done` استقر: لا قاعدة من هذه الوحدة عليه، فانتقالات البطاقة نفسها (التحويم) تعمل كما كُتبت.
 *
 * الأمان: HTML الخادم بلا أي حالة، فكل شيء ظاهر بلا JavaScript وللزواحف. هذه الوحدة تُخفي فقط ما هو
 * **تحت** الشاشة لحظة تشغيلها، وما في الشاشة أو فوقها يستقر ظاهرًا بلا حركة: لا وميض، ولا تأخير لما فوق
 * الطيّة. ومع «تقليل الحركة» لا تفعل شيئًا إطلاقًا.
 */
export const STATE_ATTRIBUTE = "data-reveal-state";
const PENDING = "pending";
const SHOWN = "shown";
const DONE = "done";
/** يبدأ الظهور قبل حافة الشاشة السفلى بقليل. */
const ROOT_MARGIN = "0px 0px -10% 0px";
/**
 * أي تقاطع يكفي (العتبة صفر): نسبة من مساحة العنصر كانت تمنع عنصرًا أطول من الشاشة بمرات (عمود بطاقات
 * طويل على الهاتف) من بلوغها أبدًا فيبقى مخفيًا. الهامش أعلاه هو ما يؤخر البداية قليلًا.
 */
const THRESHOLD = 0;
const STAGGER = "stagger";
const SETTLE_PROPERTY = "opacity";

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

/** آخر ما ينتهي انتقاله: العنصر نفسه، أو آخر أبناء الحاوية المتتابعة (أطولهم تأخيرًا). */
function lastMover(element: Element): Element {
  const isStagger = element.getAttribute(REVEAL_ATTRIBUTE) === STAGGER;
  return isStagger ? (element.lastElementChild ?? element) : element;
}

/** يُظهر العنصر، وحين ينتهي انتقاله يستقر (`done`) فتسقط قاعدة الانتقال عنه. */
function show(element: Element): void {
  const settle = (event: Event): void => {
    const transition = event as TransitionEvent;
    if (transition.target === lastMover(element) && transition.propertyName === SETTLE_PROPERTY) {
      element.removeEventListener("transitionend", settle);
      element.setAttribute(STATE_ATTRIBUTE, DONE);
    }
  };
  element.addEventListener("transitionend", settle);
  element.setAttribute(STATE_ATTRIBUTE, SHOWN);
}

/**
 * يبدأ المراقبة داخل الجذر ويرجع دالة الإيقاف. كل تشغيل (تنقل داخل التطبيق، أو إعادة تشغيل الأثر في
 * الوضع الصارم) يعيد رصد ما لم يظهر بعد، ومنه ما علّقه تشغيل سابق؛ ما ظهر أو استقر لا يُمس.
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
          show(entry.target);
        }
      }
    },
    { rootMargin: ROOT_MARGIN, threshold: THRESHOLD },
  );
  const unsettled = `[${REVEAL_ATTRIBUTE}]:not([${STATE_ATTRIBUTE}="${SHOWN}"], [${STATE_ATTRIBUTE}="${DONE}"])`;
  for (const element of root.querySelectorAll(unsettled)) {
    if (isBelowViewport(element, environment.viewportHeight)) {
      element.setAttribute(STATE_ATTRIBUTE, PENDING);
      observer.observe(element);
    } else {
      element.setAttribute(STATE_ATTRIBUTE, DONE);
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
