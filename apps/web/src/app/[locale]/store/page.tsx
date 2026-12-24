import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageIntro } from "@/components/page-intro";
import { PageShell } from "@/components/page-shell";
import { PartnerStore } from "@/components/store/partner-store";
import { ROUTES, STORE_PATH } from "@/config/routes";
import { isLocale, localizedPath, type Locale } from "@/i18n/locales";
import { pageMetadata } from "@/server/metadata";
import { loadStoreOfferCards } from "@/server/store/queries";

/** النص بحسب وجود عرض مفعّل: بلا عرض لا يُوعد الزائر بخصم. */
function storeText(locale: Locale, empty: boolean) {
  if (locale === "ar") {
    return empty
      ? {
          title: "عروض الشركاء قريبًا",
          description: "نجهّز عروضًا لأعضاء النادي. تظهر هنا فور تفعيلها.",
        }
      : {
          title: "متجر ومزايا مسار: خصومات الشركاء",
          description: "عروض شركاء النادي لأعضاء مسار الأبطال ويلا ستارت.",
        };
  }
  return empty
    ? {
        title: "Partner offers coming soon",
        description: "We are preparing offers for club members. They appear here once active.",
      }
    : {
        title: "Masar perks and partner offers",
        description: "Partner offers for Masters Way club and Yalla Start members.",
      };
}

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/store">): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  // بلا عرض مفعّل لا تُفهرس ولا تدخل الخريطة؛ وأول عرض يفتحهما معًا
  const empty = (await loadStoreOfferCards(locale === "ar")).length === 0;
  const { title, description } = storeText(locale, empty);
  return pageMetadata({ locale, path: STORE_PATH, title, description, noindex: empty });
}

/** صفحة متجر ومزايا مسار (`/store`): شراكات المطاعم والمكملات والاستشفاء الحصرية للأعضاء. */
export default async function StorePage({ params }: PageProps<"/[locale]/store">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const isArabic = locale === "ar";
  const offers = await loadStoreOfferCards(isArabic);
  const text = storeText(locale, offers.length === 0);

  return (
    <PageShell locale={locale} path={STORE_PATH}>
      <PageIntro title={text.title} lead={text.description} />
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
