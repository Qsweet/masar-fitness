// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { startReveal, STATE_ATTRIBUTE, type RevealEnvironment } from "./reveal";

const VIEWPORT = 800;

/** عنصر بموضع رأسي معلوم (jsdom بلا تخطيط، فالموضع يُحقن). */
function place(element: Element, top: number): void {
  element.getBoundingClientRect = () => ({ top }) as DOMRect;
}

function page(): {
  above: Element;
  below: Element;
  grid: Element;
  counter: Element;
  counterAbove: Element;
} {
  document.body.innerHTML = `
    <div id="above" data-reveal="fade-up"></div>
    <div id="below" data-reveal="fade-up"></div>
    <ul id="grid" data-reveal="stagger"><li></li><li></li></ul>
    <span id="counter" data-countup data-countup-to="60">60</span>
    <span id="counter-above" data-countup data-countup-to="5">5</span>`;
  const get = (id: string) => document.getElementById(id) as Element;
  const elements = {
    above: get("above"),
    below: get("below"),
    grid: get("grid"),
    counter: get("counter"),
    counterAbove: get("counter-above"),
  };
  place(elements.above, 100);
  place(elements.below, 1200);
  place(elements.grid, 2000);
  place(elements.counter, 1500);
  place(elements.counterAbove, 50);
  return elements;
}

function environment(overrides: Partial<RevealEnvironment> = {}) {
  const observed = new Set<Element>();
  let callback: (entries: readonly IntersectionObserverEntry[]) => void = () => undefined;
  const options: IntersectionObserverInit[] = [];
  const createObserver = vi.fn<RevealEnvironment["createObserver"]>((run, init) => {
    callback = run;
    options.push(init);
    return {
      observe: (element) => observed.add(element),
      unobserve: (element) => observed.delete(element),
      disconnect: () => {
        observed.clear();
      },
    };
  });
  const onCountUp = vi.fn<(element: Element) => void>();
  return {
    observed,
    options,
    onCountUp,
    createObserver,
    env: {
      reducedMotion: false,
      viewportHeight: VIEWPORT,
      createObserver,
      onCountUp,
      ...overrides,
    } satisfies RevealEnvironment,
    enter(element: Element, isIntersecting = true) {
      callback([{ target: element, isIntersecting } as IntersectionObserverEntry]);
    },
  };
}

describe("startReveal", () => {
  it("مراقب واحد للصفحة كلها", () => {
    page();
    const context = environment();
    startReveal(document, context.env);
    expect(context.createObserver).toHaveBeenCalledTimes(1);
  });

  it("ما في الشاشة أو فوقها يبقى ظاهرًا بلا إخفاء، وما تحتها وحده يُعلَّق ويُراقَب", () => {
    const { above, below, grid } = page();
    const context = environment();
    startReveal(document, context.env);
    expect(above.getAttribute(STATE_ATTRIBUTE)).toBe("done");
    expect(below.getAttribute(STATE_ATTRIBUTE)).toBe("pending");
    expect(grid.getAttribute(STATE_ATTRIBUTE)).toBe("pending");
    expect(context.observed.has(above)).toBe(false);
    expect(context.observed.has(below)).toBe(true);
  });

  it("عند الدخول: يظهر مرة واحدة ويتوقف رصده؛ وإشعار بلا تقاطع لا يغيّر شيئًا", () => {
    const { below } = page();
    const context = environment();
    startReveal(document, context.env);
    context.enter(below, false);
    expect(below.getAttribute(STATE_ATTRIBUTE)).toBe("pending");
    context.enter(below);
    expect(below.getAttribute(STATE_ATTRIBUTE)).toBe("shown");
    expect(context.observed.has(below)).toBe(false);
  });

  it("العدّاد تحت الشاشة يُعدّ مرة عند دخوله، وما في الشاشة يبقى بقيمته النهائية", () => {
    const { counter, counterAbove } = page();
    const context = environment();
    startReveal(document, context.env);
    expect(context.observed.has(counterAbove)).toBe(false);
    expect(counter.hasAttribute(STATE_ATTRIBUTE)).toBe(false);
    context.enter(counter);
    expect(context.onCountUp).toHaveBeenCalledExactlyOnceWith(counter);
    expect(context.observed.has(counter)).toBe(false);
  });

  it("تقليل الحركة: لا مراقب ولا حالة ولا عدّ، فكل شيء ظاهر فورًا بقيمته النهائية", () => {
    const { below, counter } = page();
    const context = environment({ reducedMotion: true });
    startReveal(document, context.env);
    expect(context.createObserver).not.toHaveBeenCalled();
    expect(below.hasAttribute(STATE_ATTRIBUTE)).toBe(false);
    expect(counter.textContent).toBe("60");
    expect(context.onCountUp).not.toHaveBeenCalled();
  });

  it("العتبة صفر: حاوية أطول من الشاشة بمرات تظهر عند أول تقاطع (نسبة من مساحتها لا تُبلغ أبدًا)", () => {
    const { grid } = page();
    const context = environment();
    startReveal(document, context.env);
    expect(context.options[0]?.threshold).toBe(0);
    // حاوية بارتفاع 8000px في شاشة 700px: نسبة التقاطع القصوى أقل من 0.1، والمراقب يبلّغ بالتقاطع وحده
    context.enter(grid);
    expect(grid.getAttribute(STATE_ATTRIBUTE)).toBe("shown");
  });

  it("بعد انتهاء الانتقال يستقر العنصر (done) فتسقط قاعدة الانتقال، والحاوية المتتابعة بعد آخر أبنائها", () => {
    const { below, grid } = page();
    const context = environment();
    startReveal(document, context.env);
    context.enter(below);
    const end = (target: Element, propertyName: string) => {
      const event = new Event("transitionend", { bubbles: true });
      Object.assign(event, { propertyName });
      target.dispatchEvent(event);
    };
    end(below, "transform");
    expect(below.getAttribute(STATE_ATTRIBUTE)).toBe("shown");
    end(below, "opacity");
    expect(below.getAttribute(STATE_ATTRIBUTE)).toBe("done");

    context.enter(grid);
    const [firstCard, lastCard] = Array.from(grid.children);
    if (firstCard === undefined || lastCard === undefined) {
      throw new Error("grid needs two cards");
    }
    end(firstCard, "opacity");
    expect(grid.getAttribute(STATE_ATTRIBUTE)).toBe("shown");
    end(lastCard, "opacity");
    expect(grid.getAttribute(STATE_ATTRIBUTE)).toBe("done");
  });

  it("إعادة تشغيل الأثر (الوضع الصارم): ما علّقه التشغيل الأول يُرصد من جديد ولا يبقى مخفيًا", () => {
    const { below } = page();
    const first = environment();
    const stop = startReveal(document, first.env);
    expect(below.getAttribute(STATE_ATTRIBUTE)).toBe("pending");
    stop();
    const second = environment();
    startReveal(document, second.env);
    expect(second.observed.has(below)).toBe(true);
    second.enter(below);
    expect(below.getAttribute(STATE_ATTRIBUTE)).toBe("shown");
  });

  it("إعادة التشغيل (تنقل داخل التطبيق) لا تعيد إخفاء ما ظهر، والإيقاف يفصل المراقب", () => {
    const { below } = page();
    const first = environment();
    const stop = startReveal(document, first.env);
    first.enter(below);
    stop();
    expect(first.observed.size).toBe(0);
    const second = environment();
    startReveal(document, second.env);
    expect(below.getAttribute(STATE_ATTRIBUTE)).toBe("shown");
    expect(second.observed.has(below)).toBe(false);
  });
});
