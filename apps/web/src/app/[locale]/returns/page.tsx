import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LEGAL_SETTING_IDS, LegalPage } from "@/components/pages/legal-page";
import { isLegalPageLive } from "@/content/site/legal-live";
import { LEGAL_ROUTES } from "@/config/routes";
import { isLocale } from "@/i18n/locales";
import { getSiteContent } from "@/server/content/site-content";
import { pageMetadata } from "@/server/metadata";

const PAGE = "returns";
type Props = PageProps<"/[locale]/returns">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) {
    return {};
  }
  const { dictionary, settings } = await getSiteContent(locale);
  if (!isLegalPageLive(settings[LEGAL_SETTING_IDS[PAGE]])) {
    return {};
  }
  const text = dictionary.legal[PAGE];
  return pageMetadata({
    locale,
    path: LEGAL_ROUTES[PAGE],
    title: text.title,
    description: text.metaDescription,
  });
}

/**
 * صفحة قانونية من إعدادها في اللوحة (`legal.returns`). تردّ 404 حتى ينشرها المالك بعد مراجعة مختص
 * قانوني؛ والمعاينة تعرض مسودتها للموظف قبل النشر.
 */
export default async function LegalRoutePage({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) {
    notFound();
  }
  const { dictionary, settings } = await getSiteContent(locale);
  const setting = settings[LEGAL_SETTING_IDS[PAGE]];
  if (!isLegalPageLive(setting)) {
    notFound();
  }
  return <LegalPage page={PAGE} locale={locale} dictionary={dictionary} setting={setting} />;
}
