/** ساعة النادي للمواعيد: كل يوم وأسبوع ودقيقة يُحسب بتوقيت الرياض، لا بتوقيت الخادم. */
import { formatZonedDateTime } from "../zoned-time";

export const SERVICE_TIME_ZONE = "Asia/Riyadh";

export const MINUTES_PER_DAY = 1440;
const MINUTES_PER_HOUR = 60;
const DAYS_PER_WEEK = 7;
const MS_PER_DAY = 86_400_000;
const DATE_LENGTH = 10;

export interface ClubMoment {
  /** `YYYY-MM-DD` على ساعة النادي. */
  readonly date: string;
  /** 0 = الأحد ... 6 = السبت. */
  readonly weekday: number;
  readonly minuteOfDay: number;
}

/** اللحظة كما تُقرأ على ساعة النادي. */
export function clubMoment(instant: Date, timeZone: string = SERVICE_TIME_ZONE): ClubMoment {
  const wall = formatZonedDateTime(instant, timeZone);
  const date = wall.slice(0, DATE_LENGTH);
  const [hour = 0, minute = 0] = wall
    .slice(DATE_LENGTH + 1)
    .split(":")
    .map(Number);
  return {
    date,
    weekday: new Date(`${date}T00:00:00Z`).getUTCDay(),
    minuteOfDay: hour * MINUTES_PER_HOUR + minute,
  };
}

/** أول يوم (الأحد) في أسبوع اللحظة على ساعة النادي، `YYYY-MM-DD`. */
export function clubWeekStart(instant: Date, timeZone: string = SERVICE_TIME_ZONE): string {
  const { date, weekday } = clubMoment(instant, timeZone);
  const sunday = new Date(new Date(`${date}T00:00:00Z`).getTime() - weekday * MS_PER_DAY);
  return sunday.toISOString().slice(0, DATE_LENGTH);
}

export function isWeekday(value: number): boolean {
  return Number.isInteger(value) && value >= 0 && value < DAYS_PER_WEEK;
}
