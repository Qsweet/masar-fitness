import { PageJsonLd } from "@/components/page-json-ld";
import type { SettingValues } from "@masar/domain";
import { PageIntro } from "@/components/page-intro";
import { PageShell } from "@/components/page-shell";
import { LEGAL_ROUTES, type LegalPage as LegalPageId } from "@/config/routes";
import { localizedText, textLocale } from "@/content/site/club-links";
import { formatDate } from "@/i18n/dates";
import type { Dictionary } from "@/i18n/dictionaries";
import { fill } from "@/i18n/fill";
import { directionOf, type Locale } from "@/i18n/locales";
import { cx } from "@/lib/cx";
import styles from "./info-pages.module.css";

export const LEGAL_SETTING_IDS = {
  terms: "legal.terms",
  returns: "legal.returns",
} as const satisfies Record<LegalPageId, keyof SettingValues>;

type LegalSetting = SettingValues["legal.terms"];

/** الصفحة تُفتح حين نشرها المالك بعد المراجعة القانونية وفيها قسم؛ وإلا 404 (الشرط نفسه في التذييل). */
export function isLegalPageLive(setting: LegalSetting): boolean {
  return setting.published && setting.reviewed && setting.sections.length > 0;
}

/** فقرات نص متعدد الأسطر: كل سطر فقرة، بلغته الفعلية حين سقطت الترجمة إلى العربية. */
function Paragraphs({
  text,
  locale,
}: {
  readonly text: LegalSetting["intro"];
  readonly locale: Locale;
}) {
  const lang = textLocale(text, locale);
  return localizedText(text, locale)
    .split("\n")
    .filter((line) => line !== "")
    .map((line, index) => (
      // فقرتان بالنص نفسه (سطرا جدول متطابقان) لا تتشاركان مفتاحًا
      <p key={index} lang={lang} dir={directionOf(lang)}>
        {line}
      </p>
    ));
}

interface LegalPageProps {
  readonly page: LegalPageId;
  readonly locale: Locale;
  readonly dictionary: Dictionary;
  readonly setting: LegalSetting;
}

/**
 * صفحة قانونية (الشروط، الاسترجاع) من إعدادها المنظَّم: أقسام بعنوان وفقرات نصًّا عاديًّا، بلا HTML من
 * اللوحة. العنوان والوصف من القاموس المقفل، وتاريخ آخر تحديث مما أدخله المالك.
 */
export function LegalPage({ page, locale, dictionary, setting }: LegalPageProps) {
  const text = dictionary.legal;
  const lead = fill(text.updated, { date: formatDate(setting.updatedOn, locale) });
  return (
    <PageShell locale={locale} path={LEGAL_ROUTES[page]}>
      <PageIntro title={text[page].title} lead={lead} />
      <LegalBody locale={locale} setting={setting} />
      <PageJsonLd
        locale={locale}
        dictionary={dictionary}
        path={LEGAL_ROUTES[page]}
        title={text[page].title}
        description={text[page].metaDescription}
      />
    </PageShell>
  );
}

/** جسم الصفحة القانونية: المقدمة ثم الأقسام. المفاتيح بالموضع: النص حر وقد يتكرر عنوان أو سطر. */
export function LegalBody({ locale, setting }: Pick<LegalPageProps, "locale" | "setting">) {
  return (
    <div className={cx("container", styles.body, styles.narrow)} data-testid="legal-body">
      <div className={styles.intro}>
        <Paragraphs text={setting.intro} locale={locale} />
      </div>
      {setting.sections.map((section, index) => (
        <section key={index} className={styles.legalSection}>
          <h2 lang={textLocale(section.heading, locale)}>
            {localizedText(section.heading, locale)}
          </h2>
          <Paragraphs text={section.body} locale={locale} />
        </section>
      ))}
    </div>
  );
}
