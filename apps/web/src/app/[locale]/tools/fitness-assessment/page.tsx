import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageJsonLd } from "@/components/page-json-ld";
import { PageShell } from "@/components/page-shell";
import { FitnessAssessment } from "@/components/tools/fitness-assessment";
import { ROUTES } from "@/config/routes";
import { isLocale, localizedPath } from "@/i18n/locales";
import { getSiteContent } from "@/server/content/site-content";
import { pageMetadata } from "@/server/metadata";

type Props = PageProps<"/[locale]/tools/fitness-assessment">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) {
    return {};
  }
  const { fitnessAi } = (await getSiteContent(locale)).dictionary;
  return pageMetadata({
    locale,
    path: ROUTES.fitnessAssessment,
    title: fitnessAi.title,
    description: fitnessAi.lead,
  });
}

/**
 * التقييم الرياضي الذكي في صفحته (القرار 175): خرج من الرئيسية بنصه المعتمد كما هو. الحساب في المتصفح وحده،
 * ولا يُحفظ ما يدخله الزائر ولا يدخل عنوان الصفحة.
 */
export default async function FitnessAssessmentPage({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) {
    notFound();
  }
  const { dictionary } = await getSiteContent(locale);
  const { fitnessAi } = dictionary;
  return (
    <PageShell locale={locale} path={ROUTES.fitnessAssessment}>
      <FitnessAssessment copy={fitnessAi} plansHref={localizedPath(locale, ROUTES.memberships)} />
      <PageJsonLd
        locale={locale}
        dictionary={dictionary}
        path={ROUTES.fitnessAssessment}
        title={fitnessAi.title}
        description={fitnessAi.lead}
      />
    </PageShell>
  );
}
