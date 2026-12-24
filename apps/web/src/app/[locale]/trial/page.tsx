import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageIntro } from "@/components/page-intro";
import { PageShell } from "@/components/page-shell";
import { FreeTrialForm } from "@/components/trial/free-trial-form";
import styles from "@/components/trial/free-trial.module.css";
import { Icon } from "@/components/ui/icon";
import { TRIAL_PATH } from "@/config/routes";
import { whatsappUrl } from "@/content/site/club-links";
import { isLocale } from "@/i18n/locales";
import { getSiteContent } from "@/server/content/site-content";

interface Props {
  readonly params: Promise<{ readonly locale: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return {
    title:
      locale === "ar" ? "تذكرة تجربة مجانية — مسار الأبطال" : "Free Trial Day Pass — Masar Fitness",
    description:
      locale === "ar"
        ? "احجز تذكرة تجربة مجانية ليوم كامل وجولة تعريفية في نادي مسار الأبطال الرياضي."
        : "Claim your complimentary 1-day trial pass and guided club tour at Masar Fitness.",
  };
}

export default async function FreeTrialPage({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const isAr = locale === "ar";
  const { settings } = await getSiteContent(locale);
  const whatsappBase = whatsappUrl(settings["club.contact"], "");

  return (
    <PageShell locale={locale} path={TRIAL_PATH}>
      <PageIntro
        title={isAr ? "احجز تذكرة تجربتك المجانية (Day Pass)" : "Claim Your Free Day Pass"}
        lead={
          isAr
            ? "جرّب أجواء النادي، الأجهزة، وجلسة تقييم مبدئية مع مدربينا قبل ما تقرّر الاشتراك."
            : "Experience our club, equipment, and an initial assessment with our coaches before joining."
        }
      />
      <div className="container">
        <div className={styles.wrap}>
          <section className={styles.card}>
            <ul className={styles.perks}>
              <li>
                <Icon name="check" />
                <span>{isAr ? "دخول مجاني ليوم كامل" : "Full 1-Day Club Access"}</span>
              </li>
              <li>
                <Icon name="check" />
                <span>{isAr ? "جولة وتقييم أولي مع مدرب" : "Guided Coach Assessment"}</span>
              </li>
              <li>
                <Icon name="check" />
                <span>{isAr ? "بلا أي التزام أو بطاقة بنكية" : "No Card or Commitment"}</span>
              </li>
            </ul>
            <FreeTrialForm locale={locale} whatsappBaseHref={whatsappBase} />
          </section>
        </div>
      </div>
    </PageShell>
  );
}
