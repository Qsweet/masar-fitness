import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { INTRO_ID } from "@/components/page-intro";
import { PageShell } from "@/components/page-shell";
import { PlanHero, PlanTerms } from "@/components/plans/plan-detail";
import { toPlanViews } from "@/components/plans/plan-view";
import { ContactSection } from "@/components/home/contact-section";
import { Benefits, Payment } from "@/components/plans/extras";
import { isLocale } from "@/i18n/locales";
import { PageEvent } from "@/components/tracking/page-event";
import { planPayload } from "@/components/tracking/plan-payload";
import { getMembershipPlan, getMembershipPlans } from "@/server/catalog";
import { isCheckoutEnabled } from "@/server/checkout/flag";
import { pageMetadata } from "@/server/metadata";
import { getSiteContent } from "@/server/content/site-content";

type Props = PageProps<"/[locale]/memberships/[slug]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  const plan = isLocale(locale) ? await getMembershipPlan(slug) : undefined;
  if (!isLocale(locale) || plan === undefined) {
    return {};
  }
  return pageMetadata({
    locale,
    path: `/memberships/${plan.slug}`,
    title: plan.name[locale],
    description: (await getSiteContent(locale)).dictionary.meta.planDescription,
  });
}

/**
 * صفحة اشتراك واحد، عرض مركّز لا محدِّد مكرر: السعر والمدة وزر واحد، ثم ما يشمله، ثم شروطه
 * (التفعيل والتجميد وأنه شخصي) من شروط النادي الحالية، ثم التواصل. المقارنة في صفحة الاشتراكات.
 */
export default async function PlanPage({ params }: Props) {
  const { locale, slug } = await params;
  if (!isLocale(locale)) {
    notFound();
  }
  const [plans, plan] = await Promise.all([getMembershipPlans(), getMembershipPlan(slug)]);
  const checkoutEnabled = isCheckoutEnabled();
  // الأوفر شهريًا محسوب بين كل الاشتراكات المعروضة، لا من هذا وحده
  const { dictionary, settings } = await getSiteContent(locale);
  const view = toPlanViews(plans, locale, checkoutEnabled, settings["club.contact"]).find(
    (item) => item.slug === slug,
  );
  if (plan === undefined || view === undefined) {
    notFound();
  }
  const purchaseLabel =
    view.purchase.kind === "whatsapp" ? dictionary.plan.buyWhatsapp : dictionary.plan.buyOnline;

  return (
    <PageShell
      locale={locale}
      path={`/memberships/${plan.slug}`}
      mobileAction={{ purchase: view.purchase, label: purchaseLabel }}
    >
      <PlanHero
        id={INTRO_ID}
        plan={view}
        summary={plan.summary[locale]}
        locale={locale}
        dictionary={dictionary}
      />
      <Benefits
        eyebrow={dictionary.facilities.eyebrow}
        title={dictionary.plan.includesTitle}
        benefits={view.benefits}
      />
      <PlanTerms plan={view} locale={locale} dictionary={dictionary} />
      {checkoutEnabled ? <Payment dictionary={dictionary} /> : null}
      <ContactSection locale={locale} />
      <PageEvent event="view_item" payload={planPayload(plan, locale)} />
    </PageShell>
  );
}
