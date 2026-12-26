import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageIntro } from "@/components/page-intro";
import { PageShell } from "@/components/page-shell";
import { FreeTrialForm } from "@/components/trial/free-trial-form";
import styles from "@/components/trial/free-trial.module.css";
import { Icon } from "@/components/ui/icon";
import { whatsappUrl } from "@/content/site/club-links";
import { ROUTES } from "@/config/routes";
import { trialCrumbs } from "@/content/crumbs";
import { isLocale, type Locale } from "@/i18n/locales";
import { pageMetadata } from "@/server/metadata";
import { siteIdentity } from "@/server/site-identity";
import { pageGraph } from "@/server/structured-data-pages";
import { JsonLd } from "@/components/json-ld";
import { getSiteContent } from "@/server/content/site-content";

interface Props {
  readonly params: Promise<{ readonly locale: string }>;
}

const META: Readonly<Record<Locale, { readonly title: string; readonly description: string }>> = {
  ar: {
    title: "تجربة مجانية ليوم كامل في بريدة",
    description:
      "احجز تذكرة تجربة مجانية ليوم كامل وجولة تعريفية في نادي مسار الأبطال الرياضي في بريدة.",
  },
  en: {
    title: "Free one-day gym trial in Buraydah",
    description: "Book a free one-day trial and a guided tour at Masters Way club in Buraydah.",
  },
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return pageMetadata({ locale, path: ROUTES.trial, ...META[locale] });
}

export default async function FreeTrialPage({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const isAr = locale === "ar";
  const { settings, dictionary } = await getSiteContent(locale);
  const whatsappBase = whatsappUrl(settings["club.contact"], "");

  return (
    <PageShell locale={locale} path={ROUTES.trial}>
      <PageIntro
        title={isAr ? "احجز تذكرة تجربتك المجانية" : "Book your free trial"}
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
              <li>
                <Icon name="check" />
                <span>{isAr ? "مرة واحدة لكل رقم جوال" : "Once per mobile number"}</span>
              </li>
            </ul>
            <FreeTrialForm
              locale={locale}
              whatsappBaseHref={whatsappBase}
              mobileInvalid={dictionary.checkout.errors["mobile.not_saudi_mobile"]}
              privacy={dictionary.contact.trialPrivacy}
              outcome={{ pass: dictionary.contact.trialPass, direct: dictionary.contact.direct }}
            />
          </section>
        </div>
      </div>
      <JsonLd
        data={pageGraph(siteIdentity(locale, dictionary.club.name), {
          path: ROUTES.trial,
          ...META[locale],
          crumbs: trialCrumbs(dictionary, META[locale].title),
        })}
      />
    </PageShell>
  );
}
