import type { Quote, ServiceCategory, ServiceOfferTerms } from "@masar/domain";
import { PASSES_ANCHOR } from "@/components/plans/pass-view";
import { PROGRAM_ROUTES, ROUTES } from "@/config/routes";
import { defaultDictionary } from "@/i18n/dictionaries";
import { localizedPath, type Locale } from "@/i18n/locales";

export interface BackLink {
  readonly href: string;
  readonly label: string;
  /** تذكرة يوم أو أسبوع: بلا صفحة مستقلة، فرجوعها إلى قسم التذاكر في صفحة الاشتراكات. */
  readonly pass: boolean;
}

const PROGRAM_PATHS: Readonly<Record<ServiceCategory, string>> = {
  personal_training: PROGRAM_ROUTES.personalTraining,
  rehab: PROGRAM_ROUTES.rehab,
  swimming: PROGRAM_ROUTES.swimming,
};

/** صفحة برنامج الخدمة: رجوعها وبديل باقتها. */
export function programPath(category: ServiceCategory, locale: Locale): string {
  return localizedPath(locale, PROGRAM_PATHS[category]);
}

interface Bought {
  readonly slug: string;
  readonly quote: Quote | undefined;
  readonly service: ServiceOfferTerms | null;
}

/** أين يعود من فتح صفحة الشراء: صفحة برنامج الخدمة، أو قسم التذاكر، أو صفحة الاشتراك. */
export function backLink({ slug, quote, service }: Bought, locale: Locale): BackLink {
  const { checkout, serviceSales } = defaultDictionary(locale);
  if (service !== null) {
    return {
      href: programPath(service.category, locale),
      label: serviceSales.checkout.back,
      pass: false,
    };
  }
  const pass = (quote?.lines[0]?.paidDays ?? null) !== null;
  return pass
    ? {
        href: `${localizedPath(locale, ROUTES.memberships)}#${PASSES_ANCHOR}`,
        label: checkout.backToPasses,
        pass,
      }
    : { href: localizedPath(locale, `/memberships/${slug}`), label: checkout.backToPlan, pass };
}
