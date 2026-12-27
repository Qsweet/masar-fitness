import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageJsonLd } from "@/components/page-json-ld";
import { PageShell } from "@/components/page-shell";
import styles from "@/components/tools/check/check.module.css";
import { FitnessCheck } from "@/components/tools/check/fitness-check";
import { ROUTES } from "@/config/routes";
import { whatsappUrl } from "@/content/site/club-links";
import { isLocale, localizedPath } from "@/i18n/locales";
import { getSiteContent } from "@/server/content/site-content";
import { getEnv } from "@/server/env";
import { pageMetadata } from "@/server/metadata";

type Props = PageProps<"/[locale]/tools/fitness-assessment">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) {
    return {};
  }
  const { fitnessCheck } = (await getSiteContent(locale)).dictionary;
  return pageMetadata({
    locale,
    path: ROUTES.fitnessAssessment,
    title: fitnessCheck.title,
    description: fitnessCheck.lead,
  });
}

/**
 * «اختبر لياقتك في دقيقة» (القرار 195)، على رابط التقييم السابق نفسه. أول سؤال في أول شاشة: الزائر القادم من
 * إعلان يجيب فورًا. الإجابات لا تدخل عنوان الصفحة.
 */
export default async function FitnessCheckPage({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) {
    notFound();
  }
  const { dictionary, settings } = await getSiteContent(locale);
  const { fitnessCheck, contact, checkout } = dictionary;
  const path = localizedPath(locale, ROUTES.fitnessAssessment);
  return (
    <PageShell locale={locale} path={ROUTES.fitnessAssessment}>
      <section className={styles.section}>
        <div className="container">
          <header className={styles.head}>
            <h1>{fitnessCheck.title}</h1>
            <p>{fitnessCheck.lead}</p>
          </header>
          <FitnessCheck
            locale={locale}
            text={fitnessCheck}
            shareUrl={new URL(path, getEnv().SITE_URL).toString()}
            plansHref={localizedPath(locale, ROUTES.memberships)}
            whatsappBaseHref={whatsappUrl(settings["club.contact"], "")}
            mobileInvalid={checkout.errors["mobile.not_saudi_mobile"]}
            outcome={{ pass: contact.trialPass, direct: contact.direct }}
          />
        </div>
      </section>
      <PageJsonLd
        locale={locale}
        dictionary={dictionary}
        path={ROUTES.fitnessAssessment}
        title={fitnessCheck.title}
        description={fitnessCheck.lead}
      />
    </PageShell>
  );
}
