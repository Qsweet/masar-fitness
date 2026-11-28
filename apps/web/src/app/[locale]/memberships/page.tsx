import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { INTRO_ID, PageIntro } from "@/components/page-intro";
import { PageShell } from "@/components/page-shell";
import { ComparisonTable } from "@/components/plans/comparison-table";
import { toPlanViews } from "@/components/plans/plan-view";
import { friendsHref } from "@/components/home/services-view";
import { Payment } from "@/components/plans/extras";
import { FriendsOffer } from "@/components/plans/friends-offer";
import { PlansSection } from "@/components/plans/plans-section";
import { ButtonLink } from "@/components/ui/button-link";
import { SectionHead } from "@/components/ui/section-head";
import { PHOTOS } from "@/config/photos";
import { ROUTES } from "@/config/routes";
import { isLocale, localizedPath } from "@/i18n/locales";
import { cx } from "@/lib/cx";
import { getMembershipPlans } from "@/server/catalog";
import { isCheckoutEnabled } from "@/server/checkout/flag";
import { pageMetadata } from "@/server/metadata";
import styles from "./memberships.module.css";
import { getSiteContent } from "@/server/content/site-content";

const PATH = "/memberships";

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
  });
}

export default async function MembershipsPage({ params }: PageProps<"/[locale]/memberships">) {
  const { locale } = await params;
  if (!isLocale(locale)) {
    notFound();
  }
  const { dictionary, settings } = await getSiteContent(locale);
  const contact = settings["club.contact"];
  const plans = await getMembershipPlans();
  const checkoutEnabled = isCheckoutEnabled();

  return (
    <PageShell locale={locale} path={PATH} hasPlans={plans.length > 0}>
      <PageIntro
        title={dictionary.memberships.title}
        lead={dictionary.memberships.intro}
        photo={PHOTOS.benchRow}
      />
      <PlansSection
        plans={toPlanViews(plans, locale, checkoutEnabled, contact)}
        locale={locale}
        dictionary={dictionary}
        contact={contact}
        revealAfterId={INTRO_ID}
        showEyebrow={false}
        backdrop={false}
      >
        {settings["home.sections"].friendsOffer ? (
          <FriendsOffer dictionary={dictionary} href={friendsHref(dictionary, contact)} />
        ) : null}
      </PlansSection>
      {plans.length > 1 ? (
        <section
          id="compare"
          aria-labelledby="compare-title"
          className={cx("section", "section-alt")}
        >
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
      ) : null}
      {checkoutEnabled ? <Payment dictionary={dictionary} /> : null}
    </PageShell>
  );
}
