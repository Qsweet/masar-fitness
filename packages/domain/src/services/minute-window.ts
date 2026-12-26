/**
 * نافذة بدقائق يوم على ساعة النادي. النهاية بدقائق يوم البداية، فنافذة تعبر منتصف الليل تتجاوز 1440
 * (08:00-01:00 = 480 إلى 1500). الموعد يُقرأ على يوم بدايته وعلى اليوم السابق ليُطابق ذيل نافذة عابرة.
 */
import { MINUTES_PER_DAY, clubMoment } from "./club-time";

const MS_PER_MINUTE = 60_000;
const MS_PER_DAY = 86_400_000;
const DATE_LENGTH = 10;
const DAYS_PER_WEEK = 7;

export interface MinuteWindow {
  readonly startMinute: number;
  readonly endMinute: number;
}

/** تبدأ داخل يومها، ولها طول، ولا تزيد على 24 ساعة. */
export function isMinuteWindow(window: MinuteWindow): boolean {
  const { startMinute, endMinute } = window;
  return (
    Number.isInteger(startMinute) &&
    Number.isInteger(endMinute) &&
    startMinute >= 0 &&
    startMinute < MINUTES_PER_DAY &&
    endMinute > startMinute &&
    endMinute <= startMinute + MINUTES_PER_DAY
  );
}

export function overlaps(a: MinuteWindow, b: MinuteWindow): boolean {
  return a.startMinute < b.endMinute && b.startMinute < a.endMinute;
}

export function covers(outer: MinuteWindow, inner: MinuteWindow): boolean {
  return outer.startMinute <= inner.startMinute && inner.endMinute <= outer.endMinute;
}

/** الموعد بدقائق يوم بعينه: `date` و`weekday` لذلك اليوم. */
export interface SlotAnchor extends MinuteWindow {
  readonly date: string;
  /** 0 = الأحد ... 6 = السبت. */
  readonly weekday: number;
}

/**
 * قراءتا الموعد: على يوم بدايته، وعلى اليوم السابق (بإضافة 1440). فارغة إن لم يكن له طول أو زاد على يوم.
 */
export function slotAnchors(
  slot: { readonly startsAt: Date; readonly endsAt: Date },
  timeZone: string,
): readonly SlotAnchor[] {
  const minutes = (slot.endsAt.getTime() - slot.startsAt.getTime()) / MS_PER_MINUTE;
  if (!(minutes > 0) || minutes > MINUTES_PER_DAY) {
    return [];
  }
  const start = clubMoment(slot.startsAt, timeZone);
  const previous = new Date(new Date(`${start.date}T00:00:00Z`).getTime() - MS_PER_DAY);
  const sameDay = { startMinute: start.minuteOfDay, endMinute: start.minuteOfDay + minutes };
  return [
    { date: start.date, weekday: start.weekday, ...sameDay },
    {
      date: previous.toISOString().slice(0, DATE_LENGTH),
      weekday: (start.weekday + DAYS_PER_WEEK - 1) % DAYS_PER_WEEK,
      startMinute: sameDay.startMinute + MINUTES_PER_DAY,
      endMinute: sameDay.endMinute + MINUTES_PER_DAY,
    },
  ];
}
