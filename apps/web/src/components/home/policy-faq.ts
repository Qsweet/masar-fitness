import { TRIAL_PASS_VALID_DAYS, type SettingValues } from "@masar/domain";
import {
  installmentProvidersText,
  type InstallmentProviders,
  type PlanView,
} from "@/components/plans/plan-view";
import { CLUB_FACTS } from "@/config/club-facts";
import { countText } from "@/i18n/count";
import type { Dictionary } from "@/i18n/dictionaries";
import { fill } from "@/i18n/fill";
import type { Locale } from "@/i18n/locales";
import { faqEntries, type FaqEntry } from "./faq";
import type { HoursRow, HoursView } from "./hours-view";

const ANNUAL_MONTHS = 12;

export interface PolicyFaqSource {
  readonly dictionary: Dictionary;
  readonly locale: Locale;
  readonly settings: Pick<SettingValues, "home.faq">;
  readonly plans: readonly PlanView[];
  /** مزوّدو التقسيط المفعَّلون الآن على الخادم. */
  readonly bnpl: InstallmentProviders;
  readonly hours: HoursView;
}

/** «6 أشهر و12 شهرًا» و"6 months and 12 months". */
function joined(items: readonly string[], locale: Locale): string {
  return new Intl.ListFormat(locale, { type: "conjunction" }).format(items);
}

function hoursText(rows: readonly HoursRow[], locale: Locale): string {
  return joined(
    rows.map((row) => `${row.days} ${row.range}`),
    locale,
  );
}

/** الأوقات السارية اليوم من إعداد `club.hours`، ومعها سطر الفترة الخاصة إن سرت. */
function hoursAnswer({ dictionary, locale, hours }: PolicyFaqSource): string {
  if (hours.closed) {
    return hours.notice ?? "";
  }
  const { policy } = dictionary.faq;
  const text = fill(policy.hours.answer, {
    gym: hoursText(hours.gym, locale),
    pool: hoursText(hours.pool, locale),
  });
  return hours.notice === null ? text : `${hours.notice}. ${text}`;
}

/** المدد التي تقبل التقسيط الآن، كما في بطاقاتها. بلا مزوّد أو مدة مؤهلة لا يظهر السؤال. */
function installmentsAnswer(source: PolicyFaqSource): string {
  const terms = source.plans
    .filter((plan) => plan.installmentText !== undefined)
    .map((plan) => plan.term);
  const providers = installmentProvidersText(source.bnpl, source.dictionary.plans);
  if (providers === undefined || terms.length === 0) {
    return "";
  }
  const { policy } = source.dictionary.faq;
  return fill(policy.installments.answer, {
    terms: joined(terms, source.locale),
    providers,
  });
}

/** «كلها بالمرافق نفسها» يُحسب من الكتالوج، ولا يُقال ما اختلفت المزايا. */
function differenceAnswer({ dictionary, plans }: PolicyFaqSource): string {
  const same = plans.length > 1 && plans.every((plan) => plan.benefitsShared);
  return same ? dictionary.faq.policy.difference.answer : "";
}

/**
 * أسئلة ما قبل الاشتراك من الشروط المعتمدة والبيانات الحية (القرار 203)، ثم ما أضافه المالك من اللوحة.
 * سؤال اللوحة المطابق لسؤال هنا يحل محله.
 */
export function clubFaq(source: PolicyFaqSource): FaqEntry[] {
  const { dictionary, locale, settings } = source;
  const { policy } = dictionary.faq;
  const freezeDays = (months: number) =>
    countText(months * CLUB_FACTS.freezeDaysPerPaidMonth, dictionary.days);
  const own = faqEntries(settings["home.faq"], locale);
  const taken = new Set(own.map((entry) => entry.question));
  const entries: FaqEntry[] = [
    policy.pool,
    policy.fees,
    {
      question: policy.freeze.question,
      answer: fill(policy.freeze.answer, {
        month: freezeDays(1),
        year: freezeDays(ANNUAL_MONTHS),
      }),
    },
    policy.start,
    { question: policy.installments.question, answer: installmentsAnswer(source) },
    {
      question: policy.trial.question,
      answer: fill(policy.trial.answer, {
        days: countText(TRIAL_PASS_VALID_DAYS, dictionary.days),
      }),
    },
    { question: policy.hours.question, answer: hoursAnswer(source) },
    { question: policy.difference.question, answer: differenceAnswer(source) },
  ];
  return [...entries.filter((entry) => entry.answer !== "" && !taken.has(entry.question)), ...own];
}
