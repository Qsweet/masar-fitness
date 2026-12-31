import { INSTALLMENT_FREQUENCIES } from "@masar/domain";
import { previewShortcutsAllowed } from "@/server/preview-mode";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AccountPlanCard } from "@/components/installments/order-plan";
import { MemberPortal } from "@/components/account/member-portal";
import complaintStyles from "@/components/complaints/complaints.module.css";
import { PageIntro } from "@/components/page-intro";
import { PageShell } from "@/components/page-shell";
import { ServiceSessions } from "@/components/services/service-sessions";
import { parseBookingQuery, type BookingQuery } from "@/config/service-booking";
import { PAY_PLAN_PARAM, payPlanPath } from "@/config/payments";
import { ACCOUNT_PATH, COMPLAINT_ROUTES, RETURN_TO_CHECKOUT_PARAM, ROUTES } from "@/config/routes";
import { whatsappUrl, type ClubContact } from "@/content/site/club-links";
import { isLocale, localizedPath, type Locale } from "@/i18n/locales";
import { DEMO_MEMBER_PHONE } from "@/server/account/demo";
import { loadMemberSnapshot } from "@/server/account/lookup";
import { readAuthenticatedCustomer } from "@/server/account/session";
import { getMembershipPlans } from "@/server/catalog";
import { isSlug } from "@/server/checkout/form-schema";
import { isComplaintsEnabled } from "@/server/complaints/flag";
import { customerPlan } from "@/server/installments-order";
import { onlineLinkVisible } from "@/server/online/config";
import { getMyServices, serviceAccess } from "@/server/services/my-services";
import { getSiteContent } from "@/server/content/site-content";
import { verifyPendingWalletTopupsForCustomer } from "@/server/payments/pending-topups";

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

async function resolveInitialMember(isProduction: boolean, locale: "ar" | "en") {
  const auth = await readAuthenticatedCustomer();
  if (auth !== null) {
    await verifyPendingWalletTopupsForCustomer(auth.customerId);
  }
  const targetPhone = auth?.phoneE164 ?? (isProduction ? null : DEMO_MEMBER_PHONE);
  return targetPhone === null ? null : loadMemberSnapshot(targetPhone, locale);
}

/** خدمات صاحب الجلسة الموثقة وحده؛ الحساب التجريبي للمعاينة بلا خدمات. */
async function accountServices(query: BookingQuery) {
  return getMyServices(await serviceAccess(null), query.service);
}

/** خطة التقسيط القائمة لصاحب الجلسة الموثقة وحده (القرار 220). */
async function accountPlan() {
  const auth = await readAuthenticatedCustomer();
  return auth === null ? null : customerPlan(auth.customerId);
}

interface AccountServicesProps {
  readonly services: Awaited<ReturnType<typeof accountServices>>;
  readonly plan: Awaited<ReturnType<typeof accountPlan>>;
  readonly locale: Locale;
  readonly query: BookingQuery;
  readonly contact: ClubContact;
}

/** أول ما في الحساب: الدفعة القادمة لمن اشترك بالتقسيط، ثم خدماته. */
function AccountServices({ services, plan, locale, query, contact }: AccountServicesProps) {
  return (
    <>
      {plan === null ? null : <AccountPlanCard plan={plan} locale={locale} />}
      {services === null ? null : (
        <ServiceSessions
          data={services}
          locale={locale}
          token={null}
          path={localizedPath(locale, ACCOUNT_PATH)}
          query={query}
          contact={contact}
        />
      )}
    </>
  );
}

/** رابط الشكاوى والاقتراحات أسفل الحساب (القرار 185)، وهي مفتوحة وحدها. */
function ComplaintsLink({ locale, label }: { readonly locale: Locale; readonly label: string }) {
  return isComplaintsEnabled() ? (
    <p>
      <Link href={localizedPath(locale, COMPLAINT_ROUTES.form)} className={complaintStyles.link}>
        {label}
      </Link>
    </p>
  ) : null;
}

/** صفحة دفع الباقة التي جاء منها، من معرّفها وحده. */
function checkoutToReturnTo(
  locale: Locale,
  search: Readonly<Record<string, string | string[] | undefined>>,
): string | null {
  const slug = search[RETURN_TO_CHECKOUT_PARAM];
  if (typeof slug !== "string" || !isSlug(slug)) {
    return null;
  }
  const plan = INSTALLMENT_FREQUENCIES.find((known) => known === search[PAY_PLAN_PARAM]);
  return localizedPath(locale, plan === undefined ? `/checkout/${slug}` : payPlanPath(slug, plan));
}

/**
 * صفحة حساب المشترك (/account): تعمل في الإنتاج عبر جلسة OTP الموثّقة (`masar_customer_session`)،
 * وتعرض بوابة التحقق لغير المسجّلين. في بيئة المعاينة فقط تعرض الحساب التجريبي لتسهيل المراجعة.
 */
export default async function AccountPage({
  params,
  searchParams,
}: PageProps<"/[locale]/account">) {
  const { locale } = await params;
  if (!isLocale(locale)) {
    notFound();
  }
  // اختصارات المعاينة (الحساب التجريبي) مغلقة افتراضيًا: غياب الفهرسة وحده لا يفتحها.
  const isProduction = !previewShortcutsAllowed();
  const search = await searchParams;
  const query = parseBookingQuery(search);
  const [{ dictionary, settings }, plans, initialMember, services, plan] = await Promise.all([
    getSiteContent(locale),
    getMembershipPlans(),
    resolveInitialMember(isProduction, locale),
    accountServices(query),
    accountPlan(),
  ]);
  const featured = plans.at(-1);
  const featuredPlanName =
    featured?.tier?.[locale] ?? featured?.name[locale] ?? dictionary.plans.eyebrow;
  const whatsappHref = whatsappUrl(settings["club.contact"], dictionary.location.whatsappMessage);

  return (
    <PageShell locale={locale} path={ACCOUNT_PATH}>
      <PageIntro title={dictionary.memberPortal.title} lead={dictionary.memberPortal.loginLead} />
      <section className="section">
        <div className="container">
          <MemberPortal
            locale={locale}
            copy={dictionary.memberPortal}
            initialMember={initialMember}
            demoPhone={DEMO_MEMBER_PHONE}
            isProduction={isProduction}
            featuredPlanName={featuredPlanName}
            membershipsHref={localizedPath(locale, ROUTES.memberships)}
            aiHref={localizedPath(locale, ROUTES.fitnessAssessment)}
            showOnline={onlineLinkVisible()}
            whatsappHref={whatsappHref}
            returnTo={checkoutToReturnTo(locale, search)}
            services={
              <AccountServices
                {...{ services, plan, locale, query }}
                contact={settings["club.contact"]}
              />
            }
          />
          <ComplaintsLink locale={locale} label={dictionary.complaints.link} />
        </div>
      </section>
    </PageShell>
  );
}
