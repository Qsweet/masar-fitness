import {
  INSTALLMENT_FREQUENCIES,
  installmentOffer,
  installmentTerm,
  money,
  type InstallmentFrequency,
  type InstallmentOffer,
  type InstallmentSettings,
  type Money,
} from "@masar/domain";
import { payPlanPath } from "@/config/payments";
import { countText } from "@/i18n/count";
import { defaultDictionary } from "@/i18n/dictionaries";
import { fill } from "@/i18n/fill";
import { moneyText } from "@/i18n/format";
import { localizedPath, type Locale } from "@/i18n/locales";

export interface PaymentPoint {
  readonly sequence: number;
  /** «400 ⃁» */
  readonly amount: string;
  /** «اليوم» أو «بعد 30 يومًا» */
  readonly when: string;
}

/** خيار واحد (باقة وتكرار) كما يُعرض: كل نص محسوب على الخادم من شروط المالك وسعر الباقة الآن. */
export interface DirectOptionView {
  readonly frequency: InstallmentFrequency;
  readonly label: string;
  readonly first: string;
  /** «ثم 3 دفعات بقيمة 400 ⃁ كل شهر» */
  readonly rest: string;
  readonly points: readonly PaymentPoint[];
  readonly trackLabel: string;
  readonly late: string;
  readonly href: string;
}

export interface DirectPlanView {
  readonly slug: string;
  readonly term: string;
  readonly total: string;
  readonly first: string;
  readonly options: readonly DirectOptionView[];
}

export interface DirectSource {
  readonly slug: string;
  readonly paidMonths: number | null;
  readonly price: Money;
}

type Copy = ReturnType<typeof copyFor>;

function copyFor(locale: Locale) {
  const { installments, days } = defaultDictionary(locale);
  return { installments, days, locale };
}

/** القسط الأخير يحمل فرق القسمة إن وُجد، فيُسمّى مبلغه. */
function restText(offer: InstallmentOffer, currency: Money["currency"], copy: Copy): string {
  const { installments: text, locale } = copy;
  const amounts = offer.installments.map(({ amountMinor }) => amountMinor);
  const [each = 0] = amounts;
  const last = amounts.at(-1) ?? each;
  const line = fill(text.rest[offer.frequency], {
    count: countText(amounts.length, text.payments),
    each: moneyText(money(each, currency), locale),
  });
  return last === each
    ? line
    : `${line} (${fill(text.lastPart, { last: moneyText(money(last, currency), locale) })})`;
}

/** الدفعة الأولى ثم الأقساط، كل واحدة بمبلغها ومتى. */
export function paymentPoints(offer: InstallmentOffer, locale: Locale): PaymentPoint[] {
  const { installments: text, days } = copyFor(locale);
  const first = { sequence: 0, amountMinor: offer.firstPaymentMinor, dueAfterDays: 0 };
  return [first, ...offer.installments].map(({ sequence, amountMinor, dueAfterDays }) => ({
    sequence,
    amount: moneyText(money(amountMinor), locale),
    when: sequence === 0 ? text.today : fill(text.after, { days: countText(dueAfterDays, days) }),
  }));
}

export function directOption(
  offer: InstallmentOffer,
  { slug, price }: DirectSource,
  locale: Locale,
): DirectOptionView {
  const copy = copyFor(locale);
  const { installments: text, days } = copy;
  const lastDay = offer.installments.at(-1)?.dueAfterDays ?? 0;
  return {
    frequency: offer.frequency,
    label: text.frequencies[offer.frequency],
    first: moneyText(money(offer.firstPaymentMinor, price.currency), locale),
    rest: restText(offer, price.currency, copy),
    points: paymentPoints(offer, locale),
    trackLabel: fill(text.track, {
      count: countText(offer.installments.length + 1, text.payments),
      last: countText(lastDay, days),
    }),
    late: fill(text.late, {
      grace: countText(offer.graceDays, days),
      freeze: countText(offer.freezeDays, days),
    }),
    href: localizedPath(locale, payPlanPath(slug, offer.frequency)),
  };
}

/** عروض التقسيط الصالحة لهذا السعر الآن؛ فارغة لما لا يُقسَّط أو والتقسيط مغلق. */
export function directOffers(
  settings: InstallmentSettings | null,
  { paidMonths, price }: DirectSource,
): InstallmentOffer[] {
  const term = installmentTerm(paidMonths);
  if (settings === null || term === null) {
    return [];
  }
  return INSTALLMENT_FREQUENCIES.flatMap((frequency) => {
    const offer = installmentOffer(settings, { totalMinor: price.amountMinor, term, frequency });
    return offer === null ? [] : [offer];
  });
}

/**
 * الباقات التي تُقسَّط الآن بترتيبها، للقسم في صفحة العضويات وصفحة الباقة. واحدة لكل مدة (نصف سنة وسنة): مبدّل
 * القسم يختار المدة.
 */
export function directPlanViews(
  settings: InstallmentSettings | null,
  plans: readonly DirectSource[],
  terms: readonly { readonly slug: string; readonly term: string }[],
  locale: Locale,
): DirectPlanView[] {
  const views = plans.flatMap((plan) => {
    const term = terms.find(({ slug }) => slug === plan.slug)?.term;
    const view = term === undefined ? undefined : directPlanView(settings, plan, term, locale);
    return view === undefined ? [] : [view];
  });
  return views.filter((view, index) => views.findIndex(({ term }) => term === view.term) === index);
}

/** تقسيط باقة كما يُعرض في الموقع، أو undefined. */
export function directPlanView(
  settings: InstallmentSettings | null,
  source: DirectSource,
  term: string,
  locale: Locale,
): DirectPlanView | undefined {
  const options = directOffers(settings, source).map((offer) =>
    directOption(offer, source, locale),
  );
  const [option] = options;
  return option === undefined
    ? undefined
    : {
        slug: source.slug,
        term,
        total: moneyText(source.price, locale),
        first: option.first,
        options,
      };
}
