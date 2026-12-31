import { directPlanViews } from "@/components/installments/direct-view";
import { installmentsFor } from "@/config/installments";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { JsonLd } from "@/components/json-ld";
import { INTRO_ID } from "@/components/page-intro";
import { PageShell } from "@/components/page-shell";
import { PlanHero, PlanTerms } from "@/components/plans/plan-detail";
import { toPlanViews } from "@/components/plans/plan-view";
import { Benefits, Payment } from "@/components/plans/extras";
import { planPath } from "@/config/routes";
import { planCrumbs } from "@/content/crumbs";
import { isLocale } from "@/i18n/locales";
import { PageEvent } from "@/components/tracking/page-event";
import { planPayload } from "@/components/tracking/plan-payload";
import { getMembershipPlan, getMembershipPlans } from "@/server/catalog";
import { isCheckoutEnabled } from "@/server/checkout/flag";
import { openInstallments } from "@/server/installments";
import { pageMetadata } from "@/server/metadata";
import { planMetadataText } from "@/server/plan-metadata";
import { sectionImageUrl, siteIdentity } from "@/server/site-identity";
import { planGraph } from "@/server/structured-data-pages";
import { getSiteContent } from "@/server/content/site-content";
// آخرًا عمدًا: بعد أنماط السعر، وإلا دمجهما المُجمِّع في ملف تحمّله الرئيسية (ميزانية CSS، القرار 204)
import { DirectInstallments } from "@/components/installments/direct-installments";

type Props = PageProps<"/[locale]/memberships/[slug]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  const plan = isLocale(locale) ? await getMembershipPlan(slug) : undefined;
  if (!isLocale(locale) || plan === undefined) {
    return {};
  }
  const { club } = (await getSiteContent(locale)).dictionary;
  return pageMetadata({
    locale,
    path: planPath(plan.slug),
    ...planMetadataText(plan, locale, club.name),
    section: "memberships",
  });
}

/**
 * صفحة اشتراك واحد، عرض مركّز لا محدِّد مكرر: السعر والمدة وزر واحد، ثم ما يشمله، ثم شروطه
 * (البداية والتجميد وأنه شخصي) من شروط النادي الحالية. لا نموذج تواصل هنا: القرار شراء (القرار 175).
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
  const bnpl = await openInstallments(plan.slug);
  const purchaseLabel =
    view.purchase.kind === "whatsapp" ? dictionary.plan.buyWhatsapp : dictionary.plan.buyOnline;

  return (
    <PageShell
      locale={locale}
      path={planPath(plan.slug)}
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
      <DirectInstallments
        plans={directPlanViews(bnpl.direct, [plan], [view], locale)}
        copy={dictionary.installments}
      />
      <PlanTerms plan={view} dictionary={dictionary} />
      {checkoutEnabled ? (
        <Payment dictionary={dictionary} bnpl={installmentsFor(bnpl, [plan])} />
      ) : null}
      <PageEvent event="view_item" payload={planPayload(plan, locale)} />
      <JsonLd
        data={planGraph(siteIdentity(locale, dictionary.club.name), {
          page: {
            path: planPath(plan.slug),
            ...planMetadataText(plan, locale, dictionary.club.name),
            crumbs: planCrumbs(dictionary, plan.name[locale], plan.slug),
          },
          plan,
          imageUrl: sectionImageUrl("memberships", locale),
        })}
      />
    </PageShell>
  );
}
