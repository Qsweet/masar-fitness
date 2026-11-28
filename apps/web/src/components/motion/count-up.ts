/**
 * عدّ تصاعدي لرقم معروض (القرار S12). القيمة النهائية مكتوبة في HTML من الخادم؛ هذه الوحدة تستبدل النص
 * مؤقتًا في المتصفح فقط، مرة واحدة حين يدخل الرقم الشاشة، ثم تعيده كما كان. بلا مكتبة.
 */
export const COUNT_UP_ATTRIBUTE = "data-countup";
const TO_ATTRIBUTE = "data-countup-to";
const DECIMALS_ATTRIBUTE = "data-countup-decimals";
const COUNTING_ATTRIBUTE = "data-counting";
export const COUNT_UP_DURATION_MS = 1200;
/** الأرقام لاتينية بفواصل آلاف في اللغتين، كمنسّق الموقع (`formatNumber`، القرار 15). */
const NUMBER_LOCALE = "en-US";
const MAX_DECIMALS = 2;
const DECIMAL_BASE = 10;
const EASE_POWER = 3;

/** تباطؤ في النهاية (ease-out تكعيبي): يبدأ سريعًا ويستقر بهدوء على القيمة. */
export function easeOutCubic(progress: number): number {
  const clamped = Math.min(1, Math.max(0, progress));
  return 1 - (1 - clamped) ** EASE_POWER;
}

export function formatCount(value: number, decimals: number): string {
  return new Intl.NumberFormat(NUMBER_LOCALE, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value);
}

/** القيمة المعروضة عند لحظة من الحركة: مقرَّبة لخانات الرقم، ولا تتجاوز النهاية أبدًا. */
export function countAt(to: number, decimals: number, progress: number): number {
  const scale = DECIMAL_BASE ** decimals;
  const value = Math.round(to * easeOutCubic(progress) * scale) / scale;
  return Math.min(to, value);
}

export interface CountTarget {
  readonly to: number;
  readonly decimals: number;
}

/** هدف العدّ من سمات العنصر، أو null لقيمة غير صالحة (فيبقى النص كما كتبه الخادم). */
export function readCountTarget(element: Element): CountTarget | null {
  const to = Number(element.getAttribute(TO_ATTRIBUTE));
  const decimals = Number(element.getAttribute(DECIMALS_ATTRIBUTE) ?? "0");
  const valid =
    element.getAttribute(TO_ATTRIBUTE) !== null &&
    Number.isFinite(to) &&
    to > 0 &&
    Number.isInteger(decimals) &&
    decimals >= 0 &&
    decimals <= MAX_DECIMALS;
  return valid ? { to, decimals } : null;
}

export interface CountClock {
  readonly now: () => number;
  readonly requestFrame: (callback: () => void) => void;
}

function span(document: Document, role: "ghost" | "live", text: string): HTMLSpanElement {
  const element = document.createElement("span");
  element.setAttribute(`data-countup-${role}`, "");
  element.textContent = text;
  return element;
}

/**
 * يشغّل العدّ على عنصر. أثناءه: العنصر صورة باسم القيمة النهائية (قارئ الشاشة يقرأ النهائي وحده)، وفيه
 * نسخة مخفية بالنص النهائي تحجز العرض (فلا انزياح) ونسخة حية تتغير. في النهاية يعود العنصر نصًّا كما كان.
 */
export function runCountUp(element: Element, clock: CountClock): void {
  const target = readCountTarget(element);
  const final = element.textContent;
  if (target === null || final === "" || element.hasAttribute(COUNTING_ATTRIBUTE)) {
    return;
  }
  const live = span(element.ownerDocument, "live", formatCount(0, target.decimals));
  element.setAttribute(COUNTING_ATTRIBUTE, "");
  element.setAttribute("role", "img");
  element.setAttribute("aria-label", final);
  element.replaceChildren(span(element.ownerDocument, "ghost", final), live);
  const startedAt = clock.now();
  const frame = (): void => {
    const progress = (clock.now() - startedAt) / COUNT_UP_DURATION_MS;
    if (progress >= 1) {
      element.textContent = final;
      element.removeAttribute(COUNTING_ATTRIBUTE);
      element.removeAttribute("role");
      element.removeAttribute("aria-label");
      return;
    }
    live.textContent = formatCount(countAt(target.to, target.decimals, progress), target.decimals);
    clock.requestFrame(frame);
  };
  clock.requestFrame(frame);
}
