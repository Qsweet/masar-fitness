import type { LegalText } from "@masar/domain";
import { localizedText, textLocale } from "@/content/site/club-links";
import { directionOf, type Locale } from "@/i18n/locales";

interface ParagraphsProps {
  readonly text: LegalText["intro"];
  readonly locale: Locale;
}

/** فقرات نص متعدد الأسطر: كل سطر فقرة، بلغته الفعلية حين سقطت الترجمة إلى العربية. */
export function Paragraphs({ text, locale }: ParagraphsProps) {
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

interface ContractTextProps {
  readonly text: LegalText;
  readonly locale: Locale;
  /** مستوى عناوين الأقسام: الرابع داخل نموذج الدفع تحت عنوان العقد، والثاني في النسخة الموقّعة. */
  readonly heading: "h2" | "h4";
}

/** نص العقد: المقدمة ثم الأقسام نصًّا عاديًّا بلا HTML. المفاتيح بالموضع: النص حر وقد يتكرر. */
export function ContractText({ text, locale, heading: Heading }: ContractTextProps) {
  return (
    <>
      <Paragraphs text={text.intro} locale={locale} />
      {text.sections.map((section, index) => (
        <section key={index}>
          <Heading
            lang={textLocale(section.heading, locale)}
            dir={directionOf(textLocale(section.heading, locale))}
          >
            {localizedText(section.heading, locale)}
          </Heading>
          <Paragraphs text={section.body} locale={locale} />
        </section>
      ))}
    </>
  );
}
