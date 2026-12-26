import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { About } from "@/components/home/about";
import { Facilities } from "@/components/home/facilities";
import { facilityEntries } from "@/components/home/facility-list";
import { PageIntro } from "@/components/page-intro";
import { PageJsonLd } from "@/components/page-json-ld";
import { PageShell } from "@/components/page-shell";
import styles from "@/components/pages/info-pages.module.css";
import { ButtonLink } from "@/components/ui/button-link";
import { Icon } from "@/components/ui/icon";
import { PHOTOS } from "@/config/photos";
import { ROUTES } from "@/config/routes";
import { isLocale, localizedPath } from "@/i18n/locales";
import { cx } from "@/lib/cx";
import { getSiteContent } from "@/server/content/site-content";
import { pageMetadata } from "@/server/metadata";

type Props = PageProps<"/[locale]/facilities">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) {
    return {};
  }
  const { facilitiesPage } = (await getSiteContent(locale)).dictionary;
  return pageMetadata({
    locale,
    path: ROUTES.facilities,
    title: facilitiesPage.metaTitle,
    description: facilitiesPage.metaDescription,
  });
}

/**
 * صفحة المرافق (القرار 175): الصور الخمس بمراسيها، وقائمة المرافق من اللوحة، و«أكثر من صالة حديد» الذي خرج
 * من الرئيسية، ثم فعل واحد إلى العضويات.
 */
export default async function FacilitiesPage({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) {
    notFound();
  }
  const { dictionary, settings } = await getSiteContent(locale);
  const text = dictionary.facilitiesPage;
  return (
    <PageShell locale={locale} path={ROUTES.facilities}>
      <PageIntro
        title={text.title}
        lead={dictionary.facilities.lead}
        photo={PHOTOS.functionalZone}
      />
      <Facilities
        dictionary={dictionary}
        list={facilityEntries(settings["home.facilities"], locale)}
      />
      <About dictionary={dictionary} facts={settings["club.facts"]} />
      <p className={cx("container", styles.closing)}>
        <ButtonLink href={localizedPath(locale, ROUTES.memberships)}>
          {dictionary.hero.action}
          <Icon name="arrow" />
        </ButtonLink>
      </p>
      <PageJsonLd
        locale={locale}
        dictionary={dictionary}
        path={ROUTES.facilities}
        title={text.title}
        description={text.metaDescription}
      />
    </PageShell>
  );
}
