import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Fragment } from "react";
import { JsonLd } from "@/components/json-ld";
import { PageIntro } from "@/components/page-intro";
import { PageShell } from "@/components/page-shell";
import { ProviderNames } from "@/components/tracking/provider-names";
import { ROUTES } from "@/config/routes";
import { privacyCrumbs } from "@/content/crumbs";
import { defaultDictionary } from "@/i18n/dictionaries";
import { fillNodes } from "@/i18n/fill";
import { isLocale } from "@/i18n/locales";
import { cx } from "@/lib/cx";
import { isComplaintsEnabled } from "@/server/complaints/flag";
import { getSiteContent } from "@/server/content/site-content";
import { pageMetadata } from "@/server/metadata";
import { siteIdentity } from "@/server/site-identity";
import { pageGraph } from "@/server/structured-data-pages";
import styles from "./page.module.css";

type Props = PageProps<"/[locale]/privacy">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) {
    return {};
  }
  const { meta } = defaultDictionary(locale).privacy;
  return pageMetadata({
    locale,
    path: ROUTES.privacy,
    title: meta.title,
    description: meta.description,
  });
}

/**
 * سياسة الخصوصية (ADMIN_A5_TRACKING §3.4): وصف لما يفعله الموقع فعلًا، من القاموس المقفل (`privacy`)،
 * بانتظار اعتماد المالك والمراجع القانوني.
 */
export default async function PrivacyPage({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) {
    notFound();
  }
  const text = defaultDictionary(locale).privacy;
  const { dictionary } = await getSiteContent(locale);
  const sections = isComplaintsEnabled() ? [...text.sections, text.complaints] : text.sections;
  return (
    <PageShell locale={locale} path={ROUTES.privacy}>
      <PageIntro title={text.title} lead={text.lead} />
      <div className={cx("container", styles.body)}>
        {sections.map((section) => (
          <section key={section.heading} className={styles.section}>
            <h2>{section.heading}</h2>
            <p>
              {fillNodes(section.body, {
                providers: <ProviderNames names={text.providers} locale={locale} />,
              }).map((node, index) => (
                <Fragment key={index}>{node}</Fragment>
              ))}
            </p>
          </section>
        ))}
      </div>
      <JsonLd
        data={pageGraph(siteIdentity(locale, dictionary.club.name), {
          path: ROUTES.privacy,
          title: text.meta.title,
          description: text.meta.description,
          crumbs: privacyCrumbs(dictionary),
        })}
      />
    </PageShell>
  );
}
