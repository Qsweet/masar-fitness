import { previewShortcutsAllowed } from "@/server/preview-mode";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageIntro } from "@/components/page-intro";
import { PageShell } from "@/components/page-shell";
import { PartnerPortal } from "@/components/partner/partner-portal";
import { isLocale } from "@/i18n/locales";
import { loadPartnerPortalData } from "@/server/partner/actions";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/partner">): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const isArabic = locale === "ar";
  return {
    title: isArabic ? "بوابة شركاء مسار — المبيعات والتحقق" : "Masar Partner Portal",
    robots: { index: false, follow: false },
  };
}

/** بوابة شركاء مسار (`/partner`): لوحة مبيعات الشريك (GMV) وشاشة تحقق الكاشير من قسائم QR. */
export default async function PartnerPortalPage({ params }: PageProps<"/[locale]/partner">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const isArabic = locale === "ar";
  const initialLiveData = await loadPartnerPortalData(isArabic);

  return (
    <PageShell locale={locale} path="/partner">
      <PageIntro
        title={
          isArabic
            ? "بوابة شركاء مسار — المبيعات والتحقق"
            : "Masar Partner Portal — Sales & Verification"
        }
        lead={
          isArabic
            ? "تابع إجمالي مبيعاتك المحققة من أعضاء مسار الأبطال ويلا ستارت، وتحقّق من قسائم QR داخل الفرع بضغطة زر."
            : "Track member-driven GMV live and verify single-use QR vouchers right at checkout."
        }
      />
      <section className="container section">
        <PartnerPortal
          isArabic={isArabic}
          initialLiveData={initialLiveData}
          isProduction={!previewShortcutsAllowed()}
        />
      </section>
    </PageShell>
  );
}
