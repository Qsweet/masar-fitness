import {
  clubMoment,
  clubWeekStart,
  parseZonedDateTime,
  SERVICE_TIME_ZONE,
  toAsciiDigits,
  type MinuteWindow,
  type WeeklyWindow,
} from "@masar/domain";
import type { FormValues } from "../field-form";

/** أوقات نماذج الخدمات: ‎HH:mm‎ ↔ دقائق، وأيام الجدول على ساعة النادي. منطق صرف. */
const MINUTES_PER_HOUR = 60;
const MINUTES_PER_DAY = 1440;
const TWO = 2;
const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MS_PER_DAY = 86_400_000;
const DATE_LENGTH = 10;

export const WEEK_DAYS = 7;
/** حقل وقت ‎HH:mm‎. */
export const TIME_LENGTH = 5;
/** فترتان ليومه (صباح ومساء)، وأكثر حين يكون عنده أكثر. */
export const MIN_DAY_PERIODS = 2;
export const MAX_DAY_PERIODS = 6;

function minuteOf(text: string): number | null {
  const match = TIME.exec(toAsciiDigits(text.trim()));
  return match === null ? null : Number(match[1]) * MINUTES_PER_HOUR + Number(match[TWO]);
}

export function timeText(minute: number): string {
  const inDay = minute % MINUTES_PER_DAY;
  const pad = (value: number): string => String(value).padStart(TWO, "0");
  return `${pad(Math.floor(inDay / MINUTES_PER_HOUR))}:${pad(inDay % MINUTES_PER_HOUR)}`;
}

/** نافذة من وقتين. النهاية الأصغر من البداية بعد منتصف الليل؛ وتساويهما أو نقص أحدهما ليس نافذة. */
export function parseWindow(from: string, to: string): MinuteWindow | null {
  const startMinute = minuteOf(from);
  const end = minuteOf(to);
  if (startMinute === null || end === null || startMinute === end) {
    return null;
  }
  return { startMinute, endMinute: end > startMinute ? end : end + MINUTES_PER_DAY };
}

export const ALL_FROM = "all_from";
export const ALL_TO = "all_to";

export function hourField(part: "from" | "to", weekday: number, period: number): string {
  return `${part}_${String(weekday)}_${String(period)}`;
}

function eachPeriod<T>(read: (weekday: number, period: number) => T): T[] {
  return Array.from({ length: WEEK_DAYS * MAX_DAY_PERIODS }, (_, index) =>
    read(Math.floor(index / MAX_DAY_PERIODS), index % MAX_DAY_PERIODS),
  );
}

export const HOURS_LIMITS: Readonly<Record<string, number>> = Object.fromEntries([
  [ALL_FROM, TIME_LENGTH],
  [ALL_TO, TIME_LENGTH],
  ...eachPeriod((day, period) => [
    [hourField("from", day, period), TIME_LENGTH] as const,
    [hourField("to", day, period), TIME_LENGTH] as const,
  ]).flat(),
]);

export interface ParsedHours {
  readonly windows: readonly WeeklyWindow[];
  /** حقول كُتب نصف وقتها أو وقتها غير مقروء. */
  readonly invalid: readonly string[];
}

/** ساعات الأسبوع من النموذج. «كل الأيام» إن كُتبت حلّت محل الأيام كلها. */
export function parseWeeklyHours(values: FormValues): ParsedHours {
  const from = values[ALL_FROM] ?? "";
  const to = values[ALL_TO] ?? "";
  if (from !== "" || to !== "") {
    const window = parseWindow(from, to);
    return window === null
      ? { windows: [], invalid: [ALL_FROM] }
      : {
          windows: Array.from({ length: WEEK_DAYS }, (_, weekday) => ({ weekday, ...window })),
          invalid: [],
        };
  }
  const invalid: string[] = [];
  const windows = eachPeriod((weekday, period): WeeklyWindow | null => {
    const opens = values[hourField("from", weekday, period)] ?? "";
    const closes = values[hourField("to", weekday, period)] ?? "";
    if (opens === "" && closes === "") {
      return null;
    }
    const window = parseWindow(opens, closes);
    if (window === null) {
      invalid.push(hourField("from", weekday, period));
    }
    return window === null ? null : { weekday, ...window };
  }).filter((window) => window !== null);
  return { windows, invalid };
}

export function periodsOf(windows: readonly WeeklyWindow[]): number {
  const counts = Array.from(
    { length: WEEK_DAYS },
    (_, weekday) => windows.filter((window) => window.weekday === weekday).length,
  );
  return Math.min(MAX_DAY_PERIODS, Math.max(MIN_DAY_PERIODS, ...counts));
}

export function hoursValues(windows: readonly WeeklyWindow[]): Record<string, string> {
  const values: Record<string, string> = {};
  for (let weekday = 0; weekday < WEEK_DAYS; weekday += 1) {
    const day = windows.filter((window) => window.weekday === weekday);
    for (const [period, window] of day.entries()) {
      values[hourField("from", weekday, period)] = timeText(window.startMinute);
      values[hourField("to", weekday, period)] = timeText(window.endMinute);
    }
  }
  return values;
}

/** يوم من الرابط أو من نموذج؛ null لما ليس تاريخًا قائمًا. */
export function parseDay(value: unknown): string | null {
  if (typeof value !== "string" || !DAY.test(value)) {
    return null;
  }
  const instant = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(instant.getTime()) && instant.toISOString().startsWith(value) ? value : null;
}

export function addDays(day: string, days: number): string {
  const instant = new Date(`${day}T00:00:00Z`).getTime() + days * MS_PER_DAY;
  return new Date(instant).toISOString().slice(0, DATE_LENGTH);
}

/** بداية اليوم على ساعة النادي. */
export function dayStart(day: string): Date {
  const parsed = parseZonedDateTime(`${day}T00:00`, SERVICE_TIME_ZONE);
  if (!parsed.ok) {
    throw parsed.error;
  }
  return parsed.value;
}

/** أيام الأسبوع الذي فيه اليوم، من الأحد. */
export function weekDays(day: string): string[] {
  const sunday = clubWeekStart(dayStart(day));
  return Array.from({ length: WEEK_DAYS }, (_, index) => addDays(sunday, index));
}

export function clubDay(instant: Date): string {
  return clubMoment(instant).date;
}
