import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LegalBody } from "@/components/pages/legal-page";
import { PageIntro } from "@/components/page-intro";
import { PageShell } from "@/components/page-shell";
import { CONTRACT_ROUTES } from "@/config/routes";
import { isLegalPageLive } from "@/content/site/legal-live";
import { formatDate } from "@/i18n/dates";
import { fill } from "@/i18n/fill";
import { isLocale, type Locale } from "@/i18n/locales";
import { getSiteContent } from "@/server/content/site-content";
import { CONTRACT_SETTING_IDS } from "@/server/contract/current";
import { pageMetadata } from "@/server/metadata";

type Props = PageProps<"/[locale]/contract">;

/** العقد المنشور (أو مسودته للموظف في المعاينة)، أو null: الصفحة 404. */
async function clubContract(locale: Locale) {
  const { dictionary, settings } = await getSiteContent(locale);
  const setting = settings[CONTRACT_SETTING_IDS.club];
  return isLegalPageLive(setting) ? { dictionary, setting } : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const live = isLocale(locale) ? await clubContract(locale) : null;
  if (!isLocale(locale) || live === null) {
    return {};
  }
  const { titles, metaDescription } = live.dictionary.contract;
  return pageMetadata({
    locale,
    path: CONTRACT_ROUTES.club,
    title: titles.club,
    description: metaDescription,
    noindex: true,
  });
}

/** عقد النادي في صفحة مستقلة (القرار 183): للقراءة وحدها، والتوقيع في صفحة الدفع. */
export default async function ContractPage({ params }: Props) {
  const { locale } = await params;
  const live = isLocale(locale) ? await clubContract(locale) : null;
  if (!isLocale(locale) || live === null) {
    notFound();
  }
  const { dictionary, setting } = live;
  const date = formatDate(setting.updatedOn, locale);
  return (
    <PageShell locale={locale} path={CONTRACT_ROUTES.club}>
      <PageIntro
        title={dictionary.contract.titles.club}
        lead={fill(dictionary.legal.updated, { date })}
      />
      <LegalBody locale={locale} setting={setting} />
    </PageShell>
  );
}
