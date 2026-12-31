import type { HomeSectionId, SettingValues } from "@masar/domain";
import type { ReactNode } from "react";
import { OffersShowcase } from "@/components/offers/offers-showcase";
import type { ShowcaseOfferView } from "@/components/offers/offer-view";
import type { PlanView } from "@/components/plans/plan-view";
import { PlansSection } from "@/components/plans/plans-section";
import type { Dictionary } from "@/i18n/dictionaries";
import { ROUTES } from "@/config/routes";
import { localizedPath, type Locale } from "@/i18n/locales";
import { CtaBand } from "./cta-band";
import { Facilities } from "./facilities";
import { Faq, type FaqEntry } from "./faq";
import { Highlights } from "./highlights";
import { offerView, type RatingView } from "./home-view";
import { Hours } from "./hours";
import type { HoursView } from "./hours-view";
import { Reviews } from "./reviews";
import { Services } from "./services";
import { serviceViews } from "./services-view";
import type { ProgramPrices } from "@/server/services/offerings";
import { Stats } from "./stats";

/** ما تُرسم منه أقسام الرئيسية: المحتوى المنشور (أو المعاين) وما حُسب منه مرة للصفحة. */
export interface HomeContext {
  readonly locale: Locale;
  readonly dictionary: Dictionary;
  readonly settings: SettingValues;
  /** عضويات الرئيسية وحدها (`homePlans`). */
  readonly plans: readonly PlanView[];
  /** في صفحة العضويات مدد أقصر لا تظهر هنا، أو لا. */
  readonly morePlans: "all" | "shorter";
  readonly rating: RatingView | null;
  readonly hours: HoursView;
  readonly faq: readonly FaqEntry[];
  /** عروض الواجهة السارية (القرار 117)؛ فارغة والقسم مخفي أو بلا عرض. */
  readonly offers: readonly ShowcaseOfferView[];
  /** أسعار باقات البرامج المعروضة للبيع. */
  readonly programPrices: ProgramPrices;
}

function Plans({ locale, dictionary, settings, plans, morePlans }: HomeContext) {
  return (
    <PlansSection
      plans={plans}
      locale={locale}
      dictionary={dictionary}
      contact={settings["club.contact"]}
      more={morePlans}
    />
  );
}

/**
 * أقسام الرئيسية بمعرّفاتها (ADMIN_A3_CONTENT §5.3): الصفحة ترسمها بترتيب إعداد `home.sections` وتسقط
 * المخفي. القسم الذي لا محتوى له (أسئلة، آراء، أرقام) يرسم لا شيء من نفسه.
 */
export function homeSections(context: HomeContext): Readonly<Record<HomeSectionId, ReactNode>> {
  const { locale, dictionary, settings, plans, rating, hours } = context;
  const facts = settings["club.facts"];
  return {
    highlights: <Highlights dictionary={dictionary} />,
    facilities: (
      <Facilities dictionary={dictionary} pageHref={localizedPath(locale, ROUTES.facilities)} />
    ),
    stats: <Stats dictionary={dictionary} facts={facts} rating={rating} />,
    offers: <OffersShowcase offers={context.offers} dictionary={dictionary} />,
    plans: <Plans {...context} />,
    services: (
      <Services
        dictionary={dictionary}
        services={serviceViews({ dictionary, settings, locale }, context.programPrices)}
      />
    ),
    reviews: (
      <Reviews
        locale={locale}
        dictionary={dictionary}
        rating={rating}
        testimonials={settings["home.testimonials"]}
      />
    ),
    faq: <Faq dictionary={dictionary} entries={context.faq} />,
    hours: (
      <Hours
        locale={locale}
        dictionary={dictionary}
        view={hours}
        contact={settings["club.contact"]}
      />
    ),
    cta: <CtaBand dictionary={dictionary} offer={offerView(plans, dictionary)} />,
  };
}
