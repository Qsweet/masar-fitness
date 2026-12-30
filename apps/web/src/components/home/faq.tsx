import { revealProps } from "@/components/motion/reveal-props";
import type { SettingValues } from "@masar/domain";
import { SectionHead } from "@/components/ui/section-head";
import type { Dictionary } from "@/i18n/dictionaries";
import type { Locale } from "@/i18n/locales";
import styles from "./faq.module.css";

export interface FaqEntry {
  readonly question: string;
  readonly answer: string;
}

/**
 * الأسئلة الظاهرة بلغة الزائر: الظاهر غير المعلَّق وحده، وما له سؤال وجواب بهذه اللغة. المصدر نفسه للقسم
 * ولبيانات `FAQPage` المنظَّمة، فلا يُعلَن لمحرك البحث سؤال لا يراه الزائر.
 */
export function faqEntries(setting: SettingValues["home.faq"], locale: Locale): FaqEntry[] {
  return setting.items
    .filter((item) => item.visible && !item.pending)
    .map((item) => ({ question: item.question[locale], answer: item.answer[locale] }))
    .filter((entry) => entry.question !== "" && entry.answer !== "");
}

/** أسئلة وأجوبتها: `details` أصلي يعمل بلا JavaScript ويُقرأ لقارئ الشاشة. */
export function FaqList({ entries }: { readonly entries: readonly FaqEntry[] }) {
  return (
    <div className={styles.list} {...revealProps("stagger")}>
      {entries.map((entry) => (
        <details key={entry.question} className={styles.item}>
          <summary>
            <h3 className={styles.question}>{entry.question}</h3>
          </summary>
          <p className={styles.answer}>{entry.answer}</p>
        </details>
      ))}
    </div>
  );
}

/** أسئلة ما قبل الزيارة في صفحة المرافق. */
export function VisitFaq({
  dictionary,
  entries,
}: {
  readonly dictionary: Dictionary;
  readonly entries: readonly FaqEntry[];
}) {
  const { questions } = dictionary.facilitiesPage;
  return (
    <section id="questions" className="section" aria-labelledby="questions-title">
      <div className="container">
        <SectionHead id="questions-title" title={questions.title} lead={questions.lead} />
        <FaqList entries={entries} />
      </div>
    </section>
  );
}

/**
 * الأسئلة الشائعة من إعداد `home.faq` (اللوحة).
 * القسم لا يُرسم بلا سؤال ظاهر.
 */
export function Faq({
  dictionary,
  entries,
}: {
  readonly dictionary: Dictionary;
  readonly entries: readonly FaqEntry[];
}) {
  const { faq } = dictionary;
  if (entries.length === 0) {
    return null;
  }
  return (
    <section id="faq" className="section" aria-labelledby="faq-title">
      <div className="container">
        <SectionHead id="faq-title" eyebrow={faq.eyebrow} title={faq.title} lead={faq.lead} />
        <FaqList entries={entries} />
      </div>
    </section>
  );
}
