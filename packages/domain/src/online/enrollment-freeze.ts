/**
 * تجميد اشتراك يلا ستارت (القرار 138): مرة واحدة لكل اشتراك، 7 أو 14 يومًا. ما انقضى فعلًا يُضاف إلى نهاية
 * الاشتراك بحد أقصى المدة المطلوبة. اليوم هنا 24 ساعة كاملة، كمدة الوصول نفسها.
 */
const DAY_MS = 86_400_000;

const SHORT_FREEZE_DAYS = 7;
const LONG_FREEZE_DAYS = 14;

export const DIGITAL_FREEZE_DAYS = [SHORT_FREEZE_DAYS, LONG_FREEZE_DAYS] as const;
export type DigitalFreezeDays = (typeof DIGITAL_FREEZE_DAYS)[number];

export interface DigitalFreezeFacts {
  readonly requestedDays: number;
  readonly startedAt: Date;
  /** `null` ما دام الصف مفتوحًا، ولو انقضت المدة ولم تُسوَّ بعد. */
  readonly endedAt: Date | null;
}

/** `elapsed`: انقضت المدة المطلوبة ولم يُغلق الصف بعد؛ يُعامَل كالمنتهي في الوصول وتاريخ النهاية. */
export type DigitalFreezeState = "none" | "active" | "elapsed" | "ended";

export interface ClosedDigitalFreeze {
  readonly endedAt: Date;
  readonly creditedMs: number;
  /** انتهى بانقضاء المدة لا باستئناف المشترك. */
  readonly automatic: boolean;
}

export function parseDigitalFreezeDays(value: string): DigitalFreezeDays | null {
  return DIGITAL_FREEZE_DAYS.find((days) => String(days) === value) ?? null;
}

export function digitalFreezeMs(days: number): number {
  return days * DAY_MS;
}

/** لحظة الانتهاء الآلي: البداية زائد المدة المطلوبة. */
export function digitalFreezeEndsAt(freeze: DigitalFreezeFacts): Date {
  return new Date(freeze.startedAt.getTime() + digitalFreezeMs(freeze.requestedDays));
}

export function digitalFreezeState(
  freeze: DigitalFreezeFacts | null,
  now: Date,
): DigitalFreezeState {
  if (freeze === null) return "none";
  if (freeze.endedAt !== null) return "ended";
  return now.getTime() >= digitalFreezeEndsAt(freeze).getTime() ? "elapsed" : "active";
}

/** نهاية التجميد ورصيده لو أُغلق في `now`: لا يتجاوز المدة المطلوبة مهما تأخر الإغلاق، ولا يقل عن صفر. */
export function closeDigitalFreeze(freeze: DigitalFreezeFacts, now: Date): ClosedDigitalFreeze {
  const elapsed = Math.max(0, now.getTime() - freeze.startedAt.getTime());
  const limit = digitalFreezeMs(freeze.requestedDays);
  const creditedMs = Math.min(elapsed, limit);
  return {
    endedAt: new Date(freeze.startedAt.getTime() + creditedMs),
    creditedMs,
    automatic: elapsed >= limit,
  };
}

/**
 * نهاية الاشتراك الفعلية في `now`. التاريخ المخزَّن لا يشمل التجميد إلا بعد إغلاقه، فالمفتوح يُحسب رصيده هنا:
 * من انقضى تجميده ولم يدخل بعد لا يخسر يومًا.
 */
export function effectiveDigitalExpiry(
  expiresAt: Date,
  freeze: DigitalFreezeFacts | null,
  now: Date,
): Date {
  if (freeze?.endedAt !== null) return expiresAt;
  return new Date(expiresAt.getTime() + closeDigitalFreeze(freeze, now).creditedMs);
}
