import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Contact } from "@/components/home/contact";
import { FacilityList, facilityEntries } from "@/components/home/facility-list";
import { clubToday, hoursView } from "@/components/home/hours-view";
import { PageIntro } from "@/components/page-intro";
import { PageJsonLd } from "@/components/page-json-ld";
import { PageShell } from "@/components/page-shell";
import { LocationCards } from "@/components/pages/location-cards";
import styles from "@/components/pages/info-pages.module.css";
import { ButtonLink } from "@/components/ui/button-link";
import { PHOTOS } from "@/config/photos";
import { ROUTES } from "@/config/routes";
import { isLocale, localizedPath } from "@/i18n/locales";
import { cx } from "@/lib/cx";
import { getSiteContent } from "@/server/content/site-content";
import { pageMetadata } from "@/server/metadata";
import { clubPhotoUrls, siteIdentity } from "@/server/site-identity";
import { gymNode } from "@/server/structured-data";

type Props = PageProps<"/[locale]/location">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) {
    return {};
  }
  const { locationPage } = (await getSiteContent(locale)).dictionary;
  return pageMetadata({
    locale,
    path: ROUTES.location,
    title: locationPage.metaTitle,
    description: locationPage.metaDescription,
  });
}

/**
 * صفحة الموقع والاتجاهات (docs/research/OLD_SITE_GAP.md §أ بند 19): العنوان المؤكد ورمز Plus Code، ورابط
 * ملف Google ورابط الاتجاهات (رابطان لا تضمين: CSP بلا إطار لطرف ثالث)، والأوقات السارية، والتواصل،
 * وما أدخله المالك عن المواقف والوصول. كل قيمة من الإعدادات المنشورة نفسها التي في التذييل.
 */
export default async function LocationPage({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) {
    notFound();
  }
  const { dictionary, settings } = await getSiteContent(locale);
  const text = dictionary.locationPage;
  const today = clubToday(new Date());
  const hours = hoursView(settings["club.hours"], dictionary, locale, today);
  return (
    <PageShell locale={locale} path={ROUTES.location}>
      <PageIntro title={text.title} lead={text.lead} photo={PHOTOS.machinesTurf} />
      <div className={cx("container", styles.body)}>
        <LocationCards locale={locale} dictionary={dictionary} settings={settings} hours={hours} />
        <FacilityList
          title={text.facilitiesTitle}
          entries={facilityEntries(settings["home.facilities"], locale)}
        />
        <p className={styles.actions}>
          <ButtonLink href={localizedPath(locale, ROUTES.memberships)}>
            {text.membershipsAction}
          </ButtonLink>
        </p>
      </div>
      <Contact locale={locale} dictionary={dictionary} contact={settings["club.contact"]} />
      <PageJsonLd
        locale={locale}
        dictionary={dictionary}
        path={ROUTES.location}
        title={text.title}
        description={text.metaDescription}
        nodes={[
          gymNode(siteIdentity(locale, dictionary.club.name), {
            description: dictionary.meta.homeDescription,
            imageUrls: clubPhotoUrls(),
            club: { settings, today },
          }),
        ]}
      />
    </PageShell>
  );
}
