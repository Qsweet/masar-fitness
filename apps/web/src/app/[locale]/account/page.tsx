import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MemberPortal } from "@/components/account/member-portal";
import { PageIntro } from "@/components/page-intro";
import { PageShell } from "@/components/page-shell";
import { ACCOUNT_PATH, ROUTES } from "@/config/routes";
import { whatsappUrl } from "@/content/site/club-links";
import { isLocale, localizedPath } from "@/i18n/locales";
import { DEMO_MEMBER_PHONE } from "@/server/account/actions";
import { loadMemberSnapshot } from "@/server/account/lookup";
import { getMembershipPlans } from "@/server/catalog";
import { getSiteContent } from "@/server/content/site-content";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/account">): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) {
    return {};
  }
  const { dictionary } = await getSiteContent(locale);
  return {
    title: dictionary.memberPortal.metaTitle,
    robots: { index: false, follow: false },
  };
}

/** صفحة حساب المشترك (/account): مغلقة في الإنتاج العام حتى تفعيل OTP، وتعرض الحساب التجريبي في المعاينة فقط. */
export default async function AccountPage({ params }: PageProps<"/[locale]/account">) {
  if (process.env.SITE_INDEXABLE === "true") {
    notFound();
  }
  const { locale } = await params;
  if (!isLocale(locale)) {
    notFound();
  }
  const [{ dictionary, settings }, plans, initialMember] = await Promise.all([
    getSiteContent(locale),
    getMembershipPlans(),
    loadMemberSnapshot(DEMO_MEMBER_PHONE, locale),
  ]);
  const featured = plans.at(-1);
  const featuredPlanName =
    featured?.tier?.[locale] ?? featured?.name[locale] ?? dictionary.plans.eyebrow;
  const home = localizedPath(locale);
  const whatsappHref = whatsappUrl(settings["club.contact"], dictionary.location.whatsappMessage);

  return (
    <PageShell locale={locale} path={ACCOUNT_PATH} hasPlans={plans.length > 0}>
      <PageIntro title={dictionary.memberPortal.title} lead={dictionary.memberPortal.loginLead} />
      <section className="section">
        <div className="container">
          <MemberPortal
            locale={locale}
            copy={dictionary.memberPortal}
            initialMember={initialMember}
            demoPhone={DEMO_MEMBER_PHONE}
            featuredPlanName={featuredPlanName}
            membershipsHref={localizedPath(locale, ROUTES.memberships)}
            aiHref={`${home}#masar-fit-ai`}
            whatsappHref={whatsappHref}
          />
        </div>
      </section>
    </PageShell>
  );
}
