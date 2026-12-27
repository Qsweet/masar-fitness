import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import styles from "@/components/complaints/complaints.module.css";
import { TrackForm } from "@/components/complaints/track-form";
import { PageIntro } from "@/components/page-intro";
import { PageShell } from "@/components/page-shell";
import { COMPLAINT_ROUTES } from "@/config/routes";
import { whatsappUrl } from "@/content/site/club-links";
import { isLocale, localizedPath } from "@/i18n/locales";
import { cx } from "@/lib/cx";
import { requireComplaints } from "@/server/complaints/flag";
import { getSiteContent } from "@/server/content/site-content";
import { pageMetadata } from "@/server/metadata";

type Props = PageProps<"/[locale]/complaints/status">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  requireComplaints();
  const { locale } = await params;
  if (!isLocale(locale)) {
    return {};
  }
  const { complaints } = (await getSiteContent(locale)).dictionary;
  return pageMetadata({
    locale,
    path: COMPLAINT_ROUTES.status,
    title: complaints.track.title,
    description: complaints.metaDescription,
    noindex: true,
  });
}

/** متابعة الشكوى (القرار 185): الحالة والتاريخان وحدهما، والجواب نفسه لأي رقم أو جوال غير مطابق. */
export default async function ComplaintStatusPage({ params }: Props) {
  requireComplaints();
  const { locale } = await params;
  if (!isLocale(locale)) {
    notFound();
  }
  const { dictionary, settings } = await getSiteContent(locale);
  const { track } = dictionary.complaints;
  return (
    <PageShell locale={locale} path={COMPLAINT_ROUTES.status}>
      <PageIntro title={track.title} lead={track.lead} />
      <div className={cx("container", styles.wrap)}>
        <TrackForm
          locale={locale}
          copy={dictionary.complaints}
          whatsappHref={whatsappUrl(settings["club.contact"], dictionary.location.whatsappMessage)}
        />
        <p>
          <Link href={localizedPath(locale, COMPLAINT_ROUTES.form)} className={styles.link}>
            {track.newRequest}
          </Link>
        </p>
      </div>
    </PageShell>
  );
}
