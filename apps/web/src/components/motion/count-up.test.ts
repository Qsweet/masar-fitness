// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { formatNumber } from "@/i18n/format";
import {
  countAt,
  COUNT_UP_DURATION_MS,
  easeOutCubic,
  formatCount,
  readCountTarget,
  runCountUp,
} from "./count-up";

function numberElement(text: string, attributes: Record<string, string>): HTMLElement {
  const element = document.createElement("span");
  element.textContent = text;
  for (const [name, value] of Object.entries(attributes)) {
    element.setAttribute(name, value);
  }
  document.body.replaceChildren(element);
  return element;
}

/** ساعة يدوية: الاختبار يقدّم الوقت ويشغّل الإطار التالي بنفسه. */
function manualClock() {
  let time = 0;
  let pending: (() => void) | undefined;
  return {
    clock: {
      now: () => time,
      requestFrame: (callback: () => void) => {
        pending = callback;
      },
    },
    advance(ms: number) {
      time += ms;
      const frame = pending;
      pending = undefined;
      frame?.();
    },
    hasPending: () => pending !== undefined,
  };
}

describe("easeOutCubic", () => {
  it("من 0 إلى 1، سريع في أوله وهادئ في آخره، ومحصور خارج المدى", () => {
    expect(easeOutCubic(0)).toBe(0);
    expect(easeOutCubic(1)).toBe(1);
    expect(easeOutCubic(0.5)).toBeCloseTo(0.875);
    expect(easeOutCubic(0.25)).toBeGreaterThan(0.5);
    expect(easeOutCubic(-1)).toBe(0);
    expect(easeOutCubic(2)).toBe(1);
  });
});

describe("formatCount", () => {
  it("فواصل الآلاف وأرقام لاتينية كمنسّق الموقع، وخانات عشرية ثابتة", () => {
    expect(formatCount(1841, 0)).toBe("1,841");
    expect(formatCount(1841, 0)).toBe(formatNumber(1841));
    expect(formatCount(4.5, 1)).toBe("4.5");
    expect(formatCount(4, 1)).toBe("4.0");
    expect(formatCount(0, 0)).toBe("0");
  });
});

describe("countAt", () => {
  it("يبدأ من الصفر وينتهي بالقيمة تمامًا ولا يتجاوزها، مقرَّبًا لخانات الرقم", () => {
    expect(countAt(1841, 0, 0)).toBe(0);
    expect(countAt(1841, 0, 1)).toBe(1841);
    expect(countAt(4.5, 1, 1)).toBe(4.5);
    expect(countAt(4.5, 1, 0.5)).toBe(3.9);
    for (let step = 0; step <= 20; step += 1) {
      const value = countAt(60, 0, step / 20);
      expect(Number.isInteger(value)).toBe(true);
      expect(value).toBeLessThanOrEqual(60);
    }
  });
});

describe("readCountTarget", () => {
  it("يقرأ الهدف والخانات، ويرفض الغائب وغير الرقمي", () => {
    expect(
      readCountTarget(
        numberElement("4.5", { "data-countup-to": "4.5", "data-countup-decimals": "1" }),
      ),
    ).toEqual({ to: 4.5, decimals: 1 });
    expect(readCountTarget(numberElement("60", { "data-countup-to": "60" }))).toEqual({
      to: 60,
      decimals: 0,
    });
    expect(readCountTarget(numberElement("60", {}))).toBeNull();
    expect(readCountTarget(numberElement("x", { "data-countup-to": "abc" }))).toBeNull();
    expect(
      readCountTarget(numberElement("1", { "data-countup-to": "1", "data-countup-decimals": "9" })),
    ).toBeNull();
  });
});

describe("runCountUp", () => {
  it("أثناء العدّ: القارئ يسمع النهائي وحده، ونص الخادم باقٍ في مكانه لم يُمس، وطبقة حية تتصاعد", () => {
    const element = numberElement("1,841", { "data-countup": "", "data-countup-to": "1841" });
    const serverText = element.firstChild;
    const timer = manualClock();
    runCountUp(element, timer.clock);
    expect(element.firstChild).toBe(serverText);
    expect(serverText?.textContent).toBe("1,841");
    expect(element.querySelector("[data-countup-live]")?.getAttribute("aria-hidden")).toBe("true");
    expect(element.getAttribute("role")).toBe("img");
    expect(element.getAttribute("aria-label")).toBe("1,841");
    expect(element.hasAttribute("data-counting")).toBe(true);
    expect(element.querySelector("[data-countup-live]")?.textContent).toBe("0");
    timer.advance(COUNT_UP_DURATION_MS / 2);
    const mid = element.querySelector("[data-countup-live]")?.textContent ?? "";
    expect(mid).toBe(formatCount(countAt(1841, 0, 0.5), 0));
    expect(mid).not.toBe("1,841");
  });

  it("في النهاية تُزال الطبقة والسمات المؤقتة، ونص الخادم هو نفسه", () => {
    const element = numberElement("4.5", {
      "data-countup": "",
      "data-countup-to": "4.5",
      "data-countup-decimals": "1",
    });
    const timer = manualClock();
    runCountUp(element, timer.clock);
    timer.advance(COUNT_UP_DURATION_MS / 2);
    timer.advance(COUNT_UP_DURATION_MS);
    expect(element.textContent).toBe("4.5");
    expect(element.children).toHaveLength(0);
    expect(element.hasAttribute("role")).toBe(false);
    expect(element.hasAttribute("aria-label")).toBe(false);
    expect(element.hasAttribute("data-counting")).toBe(false);
    expect(timer.hasPending()).toBe(false);
  });

  it("هدف غير صالح، أو عدّ جارٍ: لا يُمس النص", () => {
    const invalid = numberElement("2018", { "data-countup": "" });
    runCountUp(invalid, manualClock().clock);
    expect(invalid.textContent).toBe("2018");
    expect(invalid.children).toHaveLength(0);

    const running = numberElement("60", { "data-countup": "", "data-countup-to": "60" });
    const timer = manualClock();
    runCountUp(running, timer.clock);
    runCountUp(running, timer.clock);
    expect(running.querySelectorAll("[data-countup-live]")).toHaveLength(1);
  });
});
