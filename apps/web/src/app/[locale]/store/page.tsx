import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageIntro } from "@/components/page-intro";
import { PageShell } from "@/components/page-shell";
import { PartnerStore } from "@/components/store/partner-store";
import { ROUTES } from "@/config/routes";
import { isLocale, localizedPath } from "@/i18n/locales";
import { loadStoreOfferCards } from "@/server/store/queries";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/store">): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const isArabic = locale === "ar";
  // بلا عروض حقيقية في القاعدة تعرض الصفحة نماذج: لا تُفهرس ولا تدخل الخريطة
  const live = (await loadStoreOfferCards(isArabic)).some((offer) => offer.isLiveDb === true);
  return {
    ...(live ? {} : { robots: { index: false, follow: true } }),
    title: isArabic ? "متجر ومزايا مسار — خصومات الشركاء" : "Masar Perks & Store",
    description: isArabic
      ? "خصومات حصرية وهدايا مجانية لأعضاء مسار الأبطال ويلا ستارت مع أفضل المطاعم الصحية والمتاجر وعيادات الاستشفاء في السعودية."
      : "Exclusive partner discounts and complimentary perks for Masar Al-Abtal and Yalla Start members across Saudi Arabia.",
  };
}

/** صفحة متجر ومزايا مسار (`/store`): شراكات المطاعم والمكملات والاستشفاء الحصرية للأعضاء. */
export default async function StorePage({ params }: PageProps<"/[locale]/store">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const isArabic = locale === "ar";
  const offers = await loadStoreOfferCards(isArabic);

  return (
    <PageShell locale={locale} path="/store">
      <PageIntro
        title={
          isArabic ? "متجر ومزايا مسار — خصومات الشركاء" : "Masar Perks & Store — Partner Offers"
        }
        lead={
          isArabic
            ? "شراكات مختارة مع مطاعم صحية، متاجر مكملات، عيادات استشفاء، ومقاهي مختصة في السعودية — اشتراكك يدفع لنفسه."
            : "Curated Saudi partnerships across healthy meals, supplements, recovery clinics, and specialty coffee."
        }
      />
      <section className="container section">
        <PartnerStore
          offers={offers}
          isArabic={isArabic}
          membershipsHref={localizedPath(locale, ROUTES.memberships)}
          partnerPortalHref={localizedPath(locale, "/partner")}
        />
      </section>
    </PageShell>
  );
}
