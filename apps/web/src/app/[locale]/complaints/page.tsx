import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ComplaintForm } from "@/components/complaints/complaint-form";
import styles from "@/components/complaints/complaints.module.css";
import { PageIntro } from "@/components/page-intro";
import { PageShell } from "@/components/page-shell";
import { COMPLAINT_ROUTES, ROUTES } from "@/config/routes";
import { whatsappUrl } from "@/content/site/club-links";
import type { Dictionary } from "@/i18n/dictionaries";
import { isLocale, localizedPath, type Locale } from "@/i18n/locales";
import { cx } from "@/lib/cx";
import { requireComplaints } from "@/server/complaints/flag";
import { complaintPrefill } from "@/server/complaints/prefill";
import { getSiteContent } from "@/server/content/site-content";
import { pageMetadata } from "@/server/metadata";

type Props = PageProps<"/[locale]/complaints">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  requireComplaints();
  const { locale } = await params;
  if (!isLocale(locale)) {
    return {};
  }
  const { complaints } = (await getSiteContent(locale)).dictionary;
  return pageMetadata({
    locale,
    path: COMPLAINT_ROUTES.form,
    title: complaints.title,
    description: complaints.metaDescription,
    noindex: true,
  });
}

/** إشعار الخصوصية قبل النموذج: ما نحفظه ومن يقرؤه، وما لا نطلبه. */
function PrivacyNotice({ locale, copy }: { locale: Locale; copy: Dictionary["complaints"] }) {
  const { privacy } = copy;
  return (
    <section className={styles.privacy} data-testid="complaint-privacy">
      <h2>{privacy.title}</h2>
      <p>{privacy.body}</p>
      <p>{privacy.health}</p>
      <p>
        <Link href={localizedPath(locale, ROUTES.privacy)} className={styles.link}>
          {privacy.policy}
        </Link>
      </p>
    </section>
  );
}

/** الشكاوى والاقتراحات (القرار 185): 404 ما دام علمها مغلقًا، ويصلها الزائر من التذييل والحساب وحدهما. */
export default async function ComplaintsPage({ params }: Props) {
  requireComplaints();
  const { locale } = await params;
  if (!isLocale(locale)) {
    notFound();
  }
  const [{ dictionary, settings }, values] = await Promise.all([
    getSiteContent(locale),
    complaintPrefill(),
  ]);
  const copy = dictionary.complaints;
  const statusHref = localizedPath(locale, COMPLAINT_ROUTES.status);
  return (
    <PageShell locale={locale} path={COMPLAINT_ROUTES.form}>
      <PageIntro title={copy.title} lead={copy.lead} />
      <div className={cx("container", styles.wrap)}>
        <p>
          <Link href={statusHref} className={styles.link}>
            {copy.track.link}
          </Link>
        </p>
        <PrivacyNotice locale={locale} copy={copy} />
        <ComplaintForm
          locale={locale}
          copy={copy}
          initialValues={values}
          statusHref={statusHref}
          whatsappHref={whatsappUrl(settings["club.contact"], dictionary.location.whatsappMessage)}
        />
      </div>
    </PageShell>
  );
}
