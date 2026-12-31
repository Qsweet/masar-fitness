import { visibleSections, type MembershipPlan, type SettingValues } from "@masar/domain";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Fragment } from "react";
import { ScrollProgressBar, SectionReveal } from "@/components/ui/section-reveal";
import { JsonLd } from "@/components/json-ld";
import { Hero } from "@/components/home/hero/hero";
import { homeSections } from "@/components/home/home-sections";
import { heroPrice, homePlans, honestBestValue, ratingView } from "@/components/home/home-view";
import { clubToday, hoursView } from "@/components/home/hours-view";
import styles from "@/components/home/home.module.css";
import { clubFaq } from "@/components/home/policy-faq";
import { HomeSlider } from "@/components/home/slider/home-slider";
import { PageShell } from "@/components/page-shell";
import { toPlanViews } from "@/components/plans/plan-view";
import { ROUTES } from "@/config/routes";
import { ratingLine } from "@/content/site/rating-line";
import type { Dictionary } from "@/i18n/dictionaries";
import { isLocale, localizedPath, type Locale } from "@/i18n/locales";
import { getMembershipPlans } from "@/server/catalog";
import { openInstallments } from "@/server/installments";
import { isCheckoutEnabled } from "@/server/checkout/flag";
import { getSiteContent } from "@/server/content/site-content";
import { getShowcaseViews } from "@/server/showcase";
import { getProgramPrices } from "@/server/services/offerings";
import { getEnv } from "@/server/env";
import { pageMetadata } from "@/server/metadata";
import { clubPhotoUrls, siteIdentity } from "@/server/site-identity";
import { homeGraph } from "@/server/structured-data";
import { verificationMetadata } from "@/server/verification";

const PATH = "/";

export async function generateMetadata({ params }: PageProps<"/[locale]">): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) {
    return {};
  }
  const { meta, club } = (await getSiteContent(locale)).dictionary;
  const env = getEnv();
  return {
    ...(await pageMetadata({
      locale,
      path: PATH,
      title: meta.homeTitle,
      description: meta.homeDescription,
    })),
    title: { absolute: `${meta.homeTitle} | ${club.name}` },
    ...verificationMetadata(env.SITE_INDEXABLE, env.SITE_VERIFICATION),
  };
}

/** ما تعرضه الواجهة من البيانات الحية: سطر السعر، وسطر التقييم إن فعّله المالك. */
function heroProps(
  settings: SettingValues,
  dictionary: Dictionary,
  plans: readonly MembershipPlan[],
  locale: Locale,
) {
  return {
    dictionary,
    trialHref: localizedPath(locale, ROUTES.trial),
    price: heroPrice(plans, locale),
    rating: ratingLine(settings, dictionary),
  };
}

/**
 * الرئيسية: الواجهة بالفيديو، ثم شريط الشرائح من اللوحة إن سرت شريحة (ADMIN_A3_SLIDER §10)، ثم الأقسام
 * بترتيب إعداد `home.sections` وما أظهره المالك منها (الافتراضي: الأسعار بعد الواجهة، القرار 175). حقائق النادي
 * والأسئلة والأوقات من الإعدادات المنشورة، وهي نفسها ما يُعلَن في البيانات المنظَّمة.
 */
export default async function HomePage({ params }: PageProps<"/[locale]">) {
  const { locale } = await params;
  if (!isLocale(locale)) {
    notFound();
  }
  const [{ dictionary, slider, settings }, rawPlans, programPrices] = await Promise.all([
    getSiteContent(locale),
    getMembershipPlans(),
    getProgramPrices(),
  ]);
  const now = new Date();
  const contact = settings["club.contact"];
  const bnpl = await openInstallments(rawPlans[0]?.slug);
  const hours = hoursView(settings["club.hours"], dictionary, locale, clubToday(now));
  const shown = homePlans(rawPlans);
  const views = toPlanViews(shown, locale, isCheckoutEnabled(), contact, bnpl);
  const plans = honestBestValue(views, rawPlans);
  const order = visibleSections(settings["home.sections"]);
  const faq = order.includes("faq")
    ? clubFaq({ dictionary, locale, settings, plans, bnpl, hours })
    : [];
  const sections = homeSections({
    locale,
    dictionary,
    settings,
    plans,
    morePlans: shown.length < rawPlans.length ? "shorter" : "all",
    faq,
    rating: ratingView(settings["club.rating"], dictionary, locale),
    hours,
    programPrices,
    offers: order.includes("offers") ? await getShowcaseViews(locale, dictionary, contact) : [],
  });

  return (
    <PageShell
      locale={locale}
      path={PATH}
      hasPlans={plans.length > 0}
      hero={<Hero {...heroProps(settings, dictionary, shown, locale)} />}
    >
      <ScrollProgressBar />
      <HomeSlider slider={slider} locale={locale} dictionary={dictionary} now={now} />
      <div className={styles.home}>
        {order.map((id) => (
          <Fragment key={id}>
            {id === "highlights" ? sections[id] : <SectionReveal>{sections[id]}</SectionReveal>}
          </Fragment>
        ))}
      </div>
      <JsonLd
        data={homeGraph(siteIdentity(locale, dictionary.club.name), {
          description: dictionary.meta.homeDescription,
          imageUrls: clubPhotoUrls(),
          club: { settings, today: clubToday(now) },
          faq,
        })}
      />
    </PageShell>
  );
}
