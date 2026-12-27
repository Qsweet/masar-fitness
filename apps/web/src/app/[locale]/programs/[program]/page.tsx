import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageIntro } from "@/components/page-intro";
import { PageJsonLd } from "@/components/page-json-ld";
import { PageShell } from "@/components/page-shell";
import { PROGRAM_LOOK } from "@/components/home/services";
import { ProgramBody } from "@/components/pages/program-body";
import { programFromSlug, programPageView } from "@/components/pages/program-view";
import { ButtonLink } from "@/components/ui/button-link";
import { Icon } from "@/components/ui/icon";
import { PHOTOS } from "@/config/photos";
import { PROGRAM_ROUTES } from "@/config/routes";
import { isLocale } from "@/i18n/locales";
import { getProgramGuides } from "@/server/blog";
import { getSiteContent } from "@/server/content/site-content";
import { pageMetadata } from "@/server/metadata";
import { getProgramOffer } from "@/server/services/offerings";
import { siteIdentity } from "@/server/site-identity";
import { serviceNode } from "@/server/structured-data-pages";
import styles from "@/components/pages/info-pages.module.css";

type Props = PageProps<"/[locale]/programs/[program]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, program } = await params;
  const id = programFromSlug(program);
  if (!isLocale(locale) || id === undefined) {
    return {};
  }
  const { dictionary, settings } = await getSiteContent(locale);
  const view = programPageView(id, { dictionary, settings, locale });
  return pageMetadata({
    locale,
    path: PROGRAM_ROUTES[id],
    title: dictionary.programs.metaTitles[id],
    description: view.line,
  });
}

/**
 * صفحة برنامج (تدريب شخصي، تأهيل، سباحة للكبار؛ docs/research/OLD_SITE_GAP.md §أ بند 8): الوصف والتنبيه
 * ونقاط «ماذا يشمل» من إعداد البرنامج في اللوحة. الباقات ومدربوها حين تُباع من الموقع (القرار 181)،
 * وإلا فالسعر عند التواصل عبر واتساب (القرار 99).
 */
export default async function ProgramPage({ params }: Props) {
  const { locale, program } = await params;
  const id = programFromSlug(program);
  if (!isLocale(locale) || id === undefined) {
    notFound();
  }
  const { dictionary, settings } = await getSiteContent(locale);
  const view = programPageView(id, { dictionary, settings, locale });
  const offer = await getProgramOffer(id);
  return (
    <PageShell
      locale={locale}
      path={PROGRAM_ROUTES[id]}
      mobileAction={{
        purchase: { kind: "whatsapp", href: view.askHref },
        label: dictionary.programs.ask,
      }}
    >
      {offer === null ? (
        <PageIntro title={view.name} lead={view.line} />
      ) : (
        <PageIntro
          title={view.name}
          lead={view.line}
          photo={PHOTOS[PROGRAM_LOOK[id].photo]}
          photoFocus="top"
        >
          <div className={styles.introActions}>
            <ButtonLink href="#packages">{dictionary.serviceSales.offer.see}</ButtonLink>
            <ButtonLink href={view.askHref} variant="outline" external>
              <Icon name="chat" />
              {dictionary.programs.ask}
            </ButtonLink>
          </div>
        </PageIntro>
      )}
      <ProgramBody
        view={view}
        guides={await getProgramGuides(id, locale)}
        locale={locale}
        dictionary={dictionary}
        offer={offer}
      />
      <PageJsonLd
        locale={locale}
        dictionary={dictionary}
        path={PROGRAM_ROUTES[id]}
        title={view.name}
        description={view.line}
        nodes={[
          serviceNode(
            siteIdentity(locale, dictionary.club.name),
            { path: PROGRAM_ROUTES[id], name: view.name, description: view.line },
            settings["club.contact"].locality[locale],
          ),
        ]}
      />
    </PageShell>
  );
}
