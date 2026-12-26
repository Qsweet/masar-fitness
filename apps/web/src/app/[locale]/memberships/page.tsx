import { bnplAvailability } from "@masar/payments";
import type { MembershipPass, MembershipPlan } from "@masar/domain";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { JsonLd } from "@/components/json-ld";
import { PageIntro } from "@/components/page-intro";
import { PageShell } from "@/components/page-shell";
import { ComparisonTable } from "@/components/plans/comparison-table";
import { toPlanViews } from "@/components/plans/plan-view";
import { Payment } from "@/components/plans/extras";
import { OffersShowcase } from "@/components/offers/offers-showcase";
import { toPassViews } from "@/components/plans/pass-view";
import { PassesSection } from "@/components/plans/passes-section";
import { PlansSection } from "@/components/plans/plans-section";
import { RatingLine } from "@/components/rating-line/rating-line";
import { ButtonLink } from "@/components/ui/button-link";
import { SectionHead } from "@/components/ui/section-head";
import { PHOTOS } from "@/config/photos";
import { ROUTES } from "@/config/routes";
import { membershipsCrumbs } from "@/content/crumbs";
import { ratingLine } from "@/content/site/rating-line";
import type { Dictionary } from "@/i18n/dictionaries";
import { isLocale, localizedPath, type Locale } from "@/i18n/locales";
import { cx } from "@/lib/cx";
import { getMembershipPasses, getMembershipPlans } from "@/server/catalog";
import { isCheckoutEnabled } from "@/server/checkout/flag";
import { pageMetadata } from "@/server/metadata";
import { siteIdentity } from "@/server/site-identity";
import { membershipsGraph, type ShowcaseOfferData } from "@/server/structured-data-pages";
import styles from "./memberships.module.css";
import { getSiteContent } from "@/server/content/site-content";
import { getShowcaseOfferData, getShowcaseViews } from "@/server/showcase";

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

/** جدول المقارنة ورابط حاسبة تكلفة الزيارة؛ لا مقارنة لباقة واحدة. */
function Compare({
  plans,
  locale,
  dictionary,
}: {
  readonly plans: readonly MembershipPlan[];
  readonly locale: Locale;
  readonly dictionary: Dictionary;
}) {
  if (plans.length <= 1) {
    return null;
  }
  return (
    <section id="compare" aria-labelledby="compare-title" className={cx("section", "section-alt")}>
      <div className="container">
        <SectionHead
          id="compare-title"
          eyebrow={dictionary.memberships.compareEyebrow}
          title={dictionary.memberships.compareTitle}
        />
        <ComparisonTable plans={plans} locale={locale} dictionary={dictionary} />
        <p className={styles.toolLink}>
          <ButtonLink href={localizedPath(locale, ROUTES.costPerVisit)} variant="outline">
            {dictionary.tools.costPerVisit.membershipsLink}
          </ButtonLink>
        </p>
      </div>
    </section>
  );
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
  const bnpl = bnplAvailability(process.env);
  const offers = await getShowcaseViews(locale, dictionary, contact);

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
        plans={toPlanViews(plans, locale, checkoutEnabled, contact, bnpl)}
        locale={locale}
        dictionary={dictionary}
        contact={contact}
        showEyebrow={false}
        backdrop={false}
      />
      <PassesSection
        passes={toPassViews(passes, { locale, checkoutEnabled, contact })}
        dictionary={dictionary}
      />
      <Compare plans={plans} locale={locale} dictionary={dictionary} />
      {checkoutEnabled ? <Payment dictionary={dictionary} bnpl={bnpl} /> : null}
      <JsonLd
        data={structuredData(locale, dictionary, plans, await getShowcaseOfferData(locale), passes)}
      />
    </PageShell>
  );
}
