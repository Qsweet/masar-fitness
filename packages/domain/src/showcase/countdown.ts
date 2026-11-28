import { formatZonedDateTime } from "../zoned-time";

/**
 * العدّاد التنازلي لعروض الواجهة (القرار 117): المتبقي حتى النهاية الحقيقية، مقسومًا أيامًا وساعات
 * ودقائق وثواني بلا تقريب إلى الأعلى (لا يُعرض وقت أكثر مما بقي). الخادم يرسم الأول والمتصفح يكمل
 * بالدالة نفسها.
 */
export const MS_PER_SECOND = 1_000;
const SECONDS_PER_MINUTE = 60;
const MINUTES_PER_HOUR = 60;
const HOURS_PER_DAY = 24;
const MS_PER_MINUTE = MS_PER_SECOND * SECONDS_PER_MINUTE;
const MS_PER_HOUR = MS_PER_MINUTE * MINUTES_PER_HOUR;
export const MS_PER_DAY = MS_PER_HOUR * HOURS_PER_DAY;
/** آخر 24 ساعة: نافذة الإلحاح. */
export const URGENT_WINDOW_MS = MS_PER_DAY;
const DATE_LENGTH = "YYYY-MM-DD".length;

export interface CountdownParts {
  readonly days: number;
  readonly hours: number;
  readonly minutes: number;
  readonly seconds: number;
}

/** المتبقي بالمللي ثانية، ولا يقل عن صفر. */
export function remainingMs(endsAt: Date, now: Date): number {
  return Math.max(0, endsAt.getTime() - now.getTime());
}

export function countdownParts(remaining: number): CountdownParts {
  const ms = Math.max(0, Math.floor(remaining));
  return {
    days: Math.floor(ms / MS_PER_DAY),
    hours: Math.floor((ms % MS_PER_DAY) / MS_PER_HOUR),
    minutes: Math.floor((ms % MS_PER_HOUR) / MS_PER_MINUTE),
    seconds: Math.floor((ms % MS_PER_MINUTE) / MS_PER_SECOND),
  };
}

/**
 * الإلحاح في آخر 24 ساعة: «اليوم» إن كانت النهاية في يوم الآن نفسه على ساعة النادي، وإلا «غدًا»
 * (آخر 24 ساعة تعبر منتصف الليل). نهاية عند منتصف الليل تمامًا تُعدّ في اليوم الذي قبله. `none`
 * قبل آخر 24 ساعة وبعد النهاية.
 */
export type CountdownUrgency = "none" | "today" | "tomorrow";

function zonedDay(instant: Date, timeZone: string): string {
  return formatZonedDateTime(instant, timeZone).slice(0, DATE_LENGTH);
}

export function countdownUrgency(endsAt: Date, now: Date, timeZone: string): CountdownUrgency {
  const left = endsAt.getTime() - now.getTime();
  if (left <= 0 || left > URGENT_WINDOW_MS) {
    return "none";
  }
  const lastMoment = new Date(endsAt.getTime() - 1);
  return zonedDay(lastMoment, timeZone) === zonedDay(now, timeZone) ? "today" : "tomorrow";
}

/**
 * فرق ساعة المتصفح عن الخادم يُصحَّح حين يتجاوز دقيقة فقط: ساعة الزائر المضبوطة تُستعمل كما هي (زمن
 * وصول الصفحة لا يُضاف إلى العدّ)، والمنحرفة كثيرًا لا تعرض وقتًا غير صحيح.
 */
export const CLOCK_SKEW_TOLERANCE_MS = MS_PER_MINUTE;

export function clockOffset(serverNowMs: number, clientNowMs: number): number {
  const skew = serverNowMs - clientNowMs;
  return Math.abs(skew) > CLOCK_SKEW_TOLERANCE_MS ? skew : 0;
}
