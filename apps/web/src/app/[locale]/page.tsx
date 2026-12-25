import { bnplAvailability } from "@masar/payments";
import { visibleSections } from "@masar/domain";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Fragment } from "react";
import { ScrollProgressBar, SectionReveal } from "@/components/ui/section-reveal";
import { JsonLd } from "@/components/json-ld";
import { faqEntries } from "@/components/home/faq";
import { Hero } from "@/components/home/hero/hero";
import { homeSections } from "@/components/home/home-sections";
import { ratingView } from "@/components/home/home-view";
import { clubToday, hoursView } from "@/components/home/hours-view";
import { HomeSlider } from "@/components/home/slider/home-slider";
import { PageShell } from "@/components/page-shell";
import { toPlanViews } from "@/components/plans/plan-view";
import { ratingLine } from "@/content/site/rating-line";
import { isLocale } from "@/i18n/locales";
import { getMembershipPlans } from "@/server/catalog";
import { isCheckoutEnabled } from "@/server/checkout/flag";
import { getSiteContent } from "@/server/content/site-content";
import { getShowcaseViews } from "@/server/showcase";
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
    title: { absolute: `${club.name} | ${meta.homeTitle}` },
    ...verificationMetadata(env.SITE_INDEXABLE, env.SITE_VERIFICATION),
  };
}

/**
 * الرئيسية: الواجهة بالفيديو، ثم شريط الشرائح من اللوحة إن سرت شريحة (ADMIN_A3_SLIDER §10)، ثم الأقسام
 * بترتيب إعداد `home.sections` وما أظهره المالك منها (الافتراضي ترتيب تصميمه، القرار 57). حقائق النادي
 * والأسئلة والأوقات من الإعدادات المنشورة، وهي نفسها ما يُعلَن في البيانات المنظَّمة.
 */
export default async function HomePage({ params }: PageProps<"/[locale]">) {
  const { locale } = await params;
  if (!isLocale(locale)) {
    notFound();
  }
  const [{ dictionary, slider, settings }, rawPlans] = await Promise.all([
    getSiteContent(locale),
    getMembershipPlans(),
  ]);
  const now = new Date();
  const today = clubToday(now);
  const contact = settings["club.contact"];
  const plans = toPlanViews(
    rawPlans,
    locale,
    isCheckoutEnabled(),
    contact,
    bnplAvailability(process.env),
  );
  const order = visibleSections(settings["home.sections"]);
  const faq = order.includes("faq") ? faqEntries(settings["home.faq"], locale) : [];
  const sections = homeSections({
    locale,
    dictionary,
    settings,
    plans,
    faq,
    rating: ratingView(settings["club.rating"], dictionary, locale),
    hours: hoursView(settings["club.hours"], dictionary, locale, today),
    offers: order.includes("offers") ? await getShowcaseViews(locale, dictionary, contact) : [],
  });

  return (
    <PageShell
      locale={locale}
      path={PATH}
      hasPlans={plans.length > 0}
      hero={<Hero dictionary={dictionary} rating={ratingLine(settings, dictionary)} />}
    >
      <ScrollProgressBar />
      <HomeSlider slider={slider} locale={locale} dictionary={dictionary} now={now} />
      {order.map((id) => (
        <Fragment key={id}>
          {id === "highlights" ? sections[id] : <SectionReveal>{sections[id]}</SectionReveal>}
        </Fragment>
      ))}
      <JsonLd
        data={homeGraph(siteIdentity(locale, dictionary.club.name), {
          description: dictionary.meta.homeDescription,
          imageUrls: clubPhotoUrls(),
          club: { settings, today },
          faq,
        })}
      />
    </PageShell>
  );
}
