import type { HomeSectionId, SettingValues } from "@masar/domain";
import type { ReactNode } from "react";
import { OffersShowcase } from "@/components/offers/offers-showcase";
import type { ShowcaseOfferView } from "@/components/offers/offer-view";
import type { PlanView } from "@/components/plans/plan-view";
import { PlansSection } from "@/components/plans/plans-section";
import type { Dictionary } from "@/i18n/dictionaries";
import type { Locale } from "@/i18n/locales";
import { About } from "./about";
import { Contact } from "./contact";
import { CtaBand } from "./cta-band";
import { Facilities } from "./facilities";
import { facilityEntries } from "./facility-list";
import { Faq, type FaqEntry } from "./faq";
import { FitnessAiSection } from "./fitness-ai";
import { Goals } from "./goals";
import { Highlights } from "./highlights";
import { offerView, type RatingView } from "./home-view";
import { Hours } from "./hours";
import type { HoursView } from "./hours-view";
import { Reviews } from "./reviews";
import { Services } from "./services";
import { serviceViews } from "./services-view";
import { Stats } from "./stats";
import { Team } from "./team";

/** ما تُرسم منه أقسام الرئيسية: المحتوى المنشور (أو المعاين) وما حُسب منه مرة للصفحة. */
export interface HomeContext {
  readonly locale: Locale;
  readonly dictionary: Dictionary;
  readonly settings: SettingValues;
  readonly plans: readonly PlanView[];
  readonly rating: RatingView | null;
  readonly hours: HoursView;
  readonly faq: readonly FaqEntry[];
  /** عروض الواجهة السارية (القرار 117)؛ فارغة والقسم مخفي أو بلا عرض. */
  readonly offers: readonly ShowcaseOfferView[];
}

function Plans({ locale, dictionary, settings, plans }: HomeContext) {
  const contact = settings["club.contact"];
  return (
    <PlansSection
      plans={plans}
      locale={locale}
      dictionary={dictionary}
      contact={contact}
      showCompare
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
    goals: (
      <>
        <Goals dictionary={dictionary} />
        <FitnessAiSection copy={dictionary.fitnessAi} />
      </>
    ),
    facilities: (
      <Facilities
        dictionary={dictionary}
        list={facilityEntries(settings["home.facilities"], locale)}
      />
    ),
    stats: <Stats dictionary={dictionary} facts={facts} rating={rating} />,
    offers: <OffersShowcase offers={context.offers} dictionary={dictionary} />,
    plans: <Plans {...context} />,
    about: <About dictionary={dictionary} facts={facts} />,
    services: (
      <Services dictionary={dictionary} services={serviceViews({ dictionary, settings, locale })} />
    ),
    team: <Team dictionary={dictionary} />,
    reviews: (
      <Reviews
        locale={locale}
        dictionary={dictionary}
        rating={rating}
        testimonials={settings["home.testimonials"]}
      />
    ),
    faq: <Faq dictionary={dictionary} entries={context.faq} />,
    hours: <Hours dictionary={dictionary} view={hours} />,
    cta: <CtaBand dictionary={dictionary} offer={offerView(plans, dictionary)} />,
    contact: (
      <Contact
        locale={locale}
        dictionary={dictionary}
        contact={settings["club.contact"]}
        hours={hours}
      />
    ),
  };
}
