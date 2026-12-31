import type { MembershipPass, MembershipPlan } from "@masar/domain";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { JsonLd } from "@/components/json-ld";
import { Faq } from "@/components/home/faq";
import { clubToday, hoursView } from "@/components/home/hours-view";
import { clubFaq } from "@/components/home/policy-faq";
import { PageIntro } from "@/components/page-intro";
import { PageShell } from "@/components/page-shell";
import { toPlanViews } from "@/components/plans/plan-view";
import { directPlanViews } from "@/components/installments/direct-view";
import { Payment } from "@/components/plans/extras";
import { OffersShowcase } from "@/components/offers/offers-showcase";
import { toPassViews } from "@/components/plans/pass-view";
import { PassesSection } from "@/components/plans/passes-section";
import { PlansSection } from "@/components/plans/plans-section";
import { RatingLine } from "@/components/rating-line/rating-line";
import { PHOTOS } from "@/config/photos";
import { ROUTES } from "@/config/routes";
import { membershipsCrumbs } from "@/content/crumbs";
import { ratingLine } from "@/content/site/rating-line";
import type { Dictionary } from "@/i18n/dictionaries";
import { isLocale, type Locale } from "@/i18n/locales";
import { getMembershipPasses, getMembershipPlans } from "@/server/catalog";
import { isCheckoutEnabled } from "@/server/checkout/flag";
import { openInstallments } from "@/server/installments";
import { pageMetadata } from "@/server/metadata";
import { siteIdentity } from "@/server/site-identity";
import { membershipsGraph, type ShowcaseOfferData } from "@/server/structured-data-pages";
import styles from "./memberships.module.css";
import { getSiteContent } from "@/server/content/site-content";
import { getShowcaseOfferData, getShowcaseViews } from "@/server/showcase";
// آخرًا عمدًا: بعد أنماط السعر، وإلا دمجهما المُجمِّع في ملف تحمّله الرئيسية (ميزانية CSS، القرار 204)
import { DirectInstallments } from "@/components/installments/direct-installments";

const PATH = ROUTES.memberships;

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/memberships">): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) {
    return {};
  }
  const { meta } = (await getSiteContent(locale)).dictionary;
  return pageMetadata({
    locale,
    path: PATH,
    title: meta.membershipsTitle,
    description: meta.membershipsDescription,
    section: "memberships",
  });
}

/** القائمة في البيانات المنظَّمة هي الباقات المعروضة نفسها بترتيبها، بنصوص الصفحة المحلولة. */
function structuredData(
  locale: Locale,
  dictionary: Dictionary,
  plans: readonly MembershipPlan[],
  offers: readonly ShowcaseOfferData[],
  passes: readonly MembershipPass[],
) {
  const page = {
    path: PATH,
    title: dictionary.meta.membershipsTitle,
    description: dictionary.meta.membershipsDescription,
    crumbs: membershipsCrumbs(dictionary),
  };
  return membershipsGraph(siteIdentity(locale, dictionary.club.name), page, plans, offers, passes);
}

export default async function MembershipsPage({ params }: PageProps<"/[locale]/memberships">) {
  const { locale } = await params;
  if (!isLocale(locale)) {
    notFound();
  }
  const { dictionary, settings } = await getSiteContent(locale);
  const contact = settings["club.contact"];
  const plans = await getMembershipPlans();
  const passes = await getMembershipPasses();
  const checkoutEnabled = isCheckoutEnabled();
  const bnpl = await openInstallments(plans[0]?.slug);
  const offers = await getShowcaseViews(locale, dictionary, contact);
  const planViews = toPlanViews(plans, locale, checkoutEnabled, contact, bnpl);
  const faq = clubFaq({
    dictionary,
    locale,
    settings,
    plans: planViews,
    bnpl,
    hours: hoursView(settings["club.hours"], dictionary, locale, clubToday(new Date())),
  });

  return (
    <PageShell locale={locale} path={PATH} hasPlans={plans.length > 0}>
      <PageIntro
        title={dictionary.memberships.title}
        lead={dictionary.memberships.intro}
        photo={PHOTOS.benchRow}
      >
        <RatingLine line={ratingLine(settings, dictionary)} className={styles.rating} />
      </PageIntro>
      <OffersShowcase offers={offers} dictionary={dictionary} />
      <PlansSection
        plans={planViews}
        locale={locale}
        dictionary={dictionary}
        contact={contact}
        showEyebrow={false}
        backdrop={false}
      />
      <DirectInstallments
        plans={directPlanViews(bnpl.direct, plans, planViews, locale)}
        copy={dictionary.installments}
      />
      <PassesSection
        passes={toPassViews(passes, { locale, checkoutEnabled, contact })}
        dictionary={dictionary}
      />
      {checkoutEnabled ? <Payment dictionary={dictionary} bnpl={bnpl} /> : null}
      <Faq dictionary={dictionary} entries={faq} />
      <JsonLd
        data={structuredData(locale, dictionary, plans, await getShowcaseOfferData(locale), passes)}
      />
    </PageShell>
  );
}
