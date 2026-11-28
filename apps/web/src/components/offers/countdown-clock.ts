import { clockOffset, MS_PER_SECOND } from "@masar/domain";

/**
 * مؤقت واحد لكل عدّادات الصفحة (القرار 117): ثانية واحدة يقرأ عندها كل عدّاد الساعة نفسها، فلا تتفرق
 * العروض ولا تتعدد المؤقتات. يتوقف والتبويب مخفي، ويعود عند الرجوع بقراءة فورية (لا ثوانٍ فائتة).
 */
type Listener = (nowMs: number) => void;

interface ClockDeps {
  readonly now: () => number;
  readonly setInterval: (tick: () => void, ms: number) => number;
  readonly clearInterval: (id: number) => void;
  readonly document: Pick<Document, "hidden" | "addEventListener" | "removeEventListener">;
}

export interface CountdownClock {
  /** يسجّل عدّادًا ويرجع دالة إلغائه. `serverNowMs` لحظة الرسم على الخادم. */
  readonly subscribe: (listener: Listener, serverNowMs: number) => () => void;
}

export function createCountdownClock(deps: ClockDeps): CountdownClock {
  const listeners = new Set<Listener>();
  let timer: number | null = null;
  let offset = 0;
  const tick = () => {
    const now = deps.now() + offset;
    listeners.forEach((listener) => {
      listener(now);
    });
  };
  const stop = () => {
    if (timer !== null) {
      deps.clearInterval(timer);
      timer = null;
    }
  };
  const start = () => {
    if (timer === null && !deps.document.hidden && listeners.size > 0) {
      tick();
      timer = deps.setInterval(tick, MS_PER_SECOND);
    }
  };
  const onVisibility = () => {
    if (deps.document.hidden) {
      stop();
    } else {
      start();
    }
  };
  return {
    subscribe(listener, serverNowMs) {
      if (listeners.size === 0) {
        offset = clockOffset(serverNowMs, deps.now());
        deps.document.addEventListener("visibilitychange", onVisibility);
      }
      listeners.add(listener);
      start();
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) {
          stop();
          deps.document.removeEventListener("visibilitychange", onVisibility);
        }
      };
    },
  };
}

let shared: CountdownClock | null = null;

/** المؤقت المشترك في المتصفح، يُنشأ عند أول عدّاد. */
export function pageClock(): CountdownClock {
  shared ??= createCountdownClock({
    now: () => Date.now(),
    setInterval: (tick, ms) => window.setInterval(tick, ms),
    clearInterval: (id) => {
      window.clearInterval(id);
    },
    document,
  });
  return shared;
}
