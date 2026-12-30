import { activeHours, type SettingValues } from "@masar/domain";
import { CLUB_FACTS } from "@/config/club-facts";
import type { Dictionary } from "@/i18n/dictionaries";
import { fill } from "@/i18n/fill";
import type { Locale } from "@/i18n/locales";
import type { FaqEntry } from "./faq";
import type { HoursRow, HoursView } from "./hours-view";

const MIDNIGHT = "00:00";

export interface VisitFaqSource {
  readonly dictionary: Dictionary;
  readonly locale: Locale;
  readonly hours: SettingValues["club.hours"];
  readonly today: string;
  readonly view: HoursView;
  /** أسماء تذاكر اليوم والأسبوع المعروضة الآن بلغة الصفحة. */
  readonly passes: readonly string[];
}

function joined(items: readonly string[], locale: Locale): string {
  return new Intl.ListFormat(locale, { type: "conjunction" }).format(items);
}

const rowsText = (rows: readonly HoursRow[], locale: Locale) =>
  joined(
    rows.map((row) => `${row.days} ${row.range}`),
    locale,
  );

/** سؤالا الأوقات: يسقطان والنادي مغلق، وسؤال ما بعد منتصف الليل يسقط إن لم يعد صحيحًا. */
function hoursEntries(source: VisitFaqSource): FaqEntry[] {
  const { dictionary, locale, view } = source;
  if (view.closed) {
    return [];
  }
  const { lateNight, friday } = dictionary.facilitiesPage.questions;
  const { satThu } = activeHours(source.hours, source.today).gym;
  const isLate = satThu.closes > MIDNIGHT && satThu.closes < satThu.opens;
  const fridayRange = (rows: readonly HoursRow[]) =>
    rows.find((row) => row.days === dictionary.hours.days.fri)?.range ?? "";
  const late = {
    question: lateNight.question,
    answer: fill(lateNight.answer, {
      age: String(CLUB_FACTS.minimumAge),
      gym: rowsText(view.gym, locale),
      pool: rowsText(view.pool, locale),
    }),
  };
  return [
    ...(isLate ? [late] : []),
    {
      question: friday.question,
      answer: fill(friday.answer, { gym: fridayRange(view.gym), pool: fridayRange(view.pool) }),
    },
  ];
}

/** أسئلة من يقارن الأندية قبل الزيارة: كل جواب من بيان حي أو حقيقة مثبتة، والسؤال الذي لم يعد صحيحًا يختفي. */
export function visitFaq(source: VisitFaqSource): FaqEntry[] {
  const { depth, passes } = source.dictionary.facilitiesPage.questions;
  return [
    ...hoursEntries(source),
    { question: depth.question, answer: fill(depth.answer, CLUB_FACTS.poolDepthMeters) },
    ...(source.passes.length === 0
      ? []
      : [
          {
            question: passes.question,
            answer: fill(passes.answer, { passes: joined(source.passes, source.locale) }),
          },
        ]),
  ];
}
