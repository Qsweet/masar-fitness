import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LegalBody } from "@/components/pages/legal-page";
import { PageIntro } from "@/components/page-intro";
import { PageShell } from "@/components/page-shell";
import { INSTALLMENT_TERMS_ROUTE } from "@/config/routes";
import { isLegalPageLive } from "@/content/site/legal-live";
import { formatDate } from "@/i18n/dates";
import { fill } from "@/i18n/fill";
import { isLocale, type Locale } from "@/i18n/locales";
import { getSiteContent } from "@/server/content/site-content";
import { pageMetadata } from "@/server/metadata";

type Props = PageProps<"/[locale]/installment-terms">;

/** شروط التقسيط المنشورة (أو مسودته للموظف في المعاينة)، أو null: الصفحة 404. */
async function installmentTerms(locale: Locale) {
  const { dictionary, settings } = await getSiteContent(locale);
  const setting = settings["legal.installments"];
  return isLegalPageLive(setting) ? { dictionary, setting } : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const live = isLocale(locale) ? await installmentTerms(locale) : null;
  if (!isLocale(locale) || live === null) {
    return {};
  }
  const { terms } = live.dictionary.installments;
  return pageMetadata({
    locale,
    path: INSTALLMENT_TERMS_ROUTE,
    title: terms.title,
    description: terms.description,
    noindex: true,
  });
}

/** شروط التقسيط في صفحة مستقلة (القرار 220): للقراءة وحدها، والتوقيع في صفحة الدفع. */
export default async function InstallmentTermsPage({ params }: Props) {
  const { locale } = await params;
  const live = isLocale(locale) ? await installmentTerms(locale) : null;
  if (!isLocale(locale) || live === null) {
    notFound();
  }
  const { dictionary, setting } = live;
  const date = formatDate(setting.updatedOn, locale);
  return (
    <PageShell locale={locale} path={INSTALLMENT_TERMS_ROUTE}>
      <PageIntro
        title={dictionary.installments.terms.title}
        lead={fill(dictionary.legal.updated, { date })}
      />
      <LegalBody locale={locale} setting={setting} />
    </PageShell>
  );
}
