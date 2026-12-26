import type { Locale } from "./locales";

/**
 * تقويم ميلادي وأرقام لاتينية في اللغتين (القرار 15). ‎ar-SA‎ وحده يعني التقويم الهجري،
 * فالتقويم يُحدَّد صراحةً. التاريخ يوم تقويمي بلا وقت، فيُقرأ ويُكتب بتوقيت UTC حتى لا يزحف يومًا.
 */
const DATE_LOCALES: Readonly<Record<Locale, string>> = {
  ar: "ar-SA-u-ca-gregory-nu-latn",
  en: "en-GB-u-ca-gregory",
};

/** «25 نوفمبر 2026» / «25 November 2026» من ‎2026-11-25‎. */
export function formatDate(isoDate: string, locale: Locale): string {
  return new Intl.DateTimeFormat(DATE_LOCALES[locale], {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${isoDate}T00:00:00Z`));
}

/** «25 نوفمبر 2026، 3:30 م» بمنطقة زمنية معلومة (النادي) لا بمنطقة الخادم ولا الزائر. */
export function formatDateTime(instant: Date, timeZone: string, locale: Locale): string {
  return new Intl.DateTimeFormat(DATE_LOCALES[locale], {
    timeZone,
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(instant);
}

/** «الأحد 10 يناير» بمنطقة زمنية معلومة: يوم موعد قريب، بلا سنة. */
export function formatWeekday(instant: Date, timeZone: string, locale: Locale): string {
  return new Intl.DateTimeFormat(DATE_LOCALES[locale], {
    timeZone,
    weekday: "long",
    month: "long",
    day: "numeric",
  }).format(instant);
}

/** «1:30 م» / «1:30 pm» بمنطقة زمنية معلومة. */
export function formatTime(instant: Date, timeZone: string, locale: Locale): string {
  return new Intl.DateTimeFormat(DATE_LOCALES[locale], {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(instant);
}
