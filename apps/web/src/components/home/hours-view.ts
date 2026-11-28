import {
  activeHours,
  DAY_GROUPS,
  formatZonedDateTime,
  type AreaHours,
  type SettingValues,
} from "@masar/domain";
import { CLUB_TIME_ZONE } from "@/config/site-settings/club";
import { formatClock } from "@/i18n/clock";
import { formatDate } from "@/i18n/dates";
import type { Dictionary } from "@/i18n/dictionaries";
import { fill } from "@/i18n/fill";
import type { Locale } from "@/i18n/locales";

/** صف ساعات جاهز للعرض: «السبت – الخميس» و«6:00 ص – 2:00 ص». */
export interface HoursRow {
  readonly days: string;
  readonly range: string;
}

const DATE_LENGTH = 10;

/** اليوم بتقويم النادي (`YYYY-MM-DD`): به تُحسب الفترة الخاصة السارية ونافذة شريط الإعلان. */
export function clubToday(now: Date): string {
  return formatZonedDateTime(now, CLUB_TIME_ZONE).slice(0, DATE_LENGTH);
}

/** ساعات النادي أو المسبح بصيغة القاموس. */
export function hoursRows(area: AreaHours, dictionary: Dictionary): HoursRow[] {
  const { hours } = dictionary;
  return DAY_GROUPS.map((group) => ({
    days: hours.days[group],
    range: fill(hours.range, {
      opens: formatClock(area[group].opens, hours),
      closes: formatClock(area[group].closes, hours),
    }),
  }));
}

/**
 * الأوقات السارية اليوم من إعداد `club.hours`: المعتاد، أو الفترة الخاصة (رمضان، العيد) باسمها ومداها.
 * فترة «مغلق» بلا جداول. المصدر نفسه لقسم الأوقات والتذييل والتواصل وصفحة الموقع والبيانات المنظَّمة.
 */
export interface HoursView {
  readonly gym: readonly HoursRow[];
  readonly pool: readonly HoursRow[];
  /** سطر الفترة الخاصة السارية، أو null للمعتاد. */
  readonly notice: string | null;
  readonly closed: boolean;
}

export function hoursView(
  hours: SettingValues["club.hours"],
  dictionary: Dictionary,
  locale: Locale,
  today: string,
): HoursView {
  const active = activeHours(hours, today);
  const { special } = active;
  if (special === null) {
    return {
      gym: hoursRows(active.gym, dictionary),
      pool: hoursRows(active.pool, dictionary),
      notice: null,
      closed: false,
    };
  }
  const values = {
    name: special.name[locale],
    from: formatDate(special.from, locale),
    to: formatDate(special.to, locale),
  };
  return {
    gym: special.closed ? [] : hoursRows(active.gym, dictionary),
    pool: special.closed ? [] : hoursRows(active.pool, dictionary),
    notice: fill(special.closed ? dictionary.hours.closed : dictionary.hours.special, values),
    closed: special.closed,
  };
}
