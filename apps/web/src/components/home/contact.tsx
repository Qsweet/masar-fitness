import { SectionHead } from "@/components/ui/section-head";
import { whatsappDigits, whatsappUrl, type ClubContact } from "@/content/site/club-links";
import type { Dictionary } from "@/i18n/dictionaries";
import type { Locale } from "@/i18n/locales";
import { cx } from "@/lib/cx";
import { ContactForm } from "./contact-form";
import styles from "./contact.module.css";

interface ContactProps {
  readonly locale: Locale;
  readonly dictionary: Dictionary;
  /** إعداد التواصل المنشور (`club.contact`). */
  readonly contact: ClubContact;
}

/** «تواصل معنا» في صفحة الموقع والأوقات (القرار 175): نموذج يحفظ الاستفسار ثم يفتح واتساب برسالة جاهزة. */
export function Contact({ locale, dictionary, contact }: ContactProps) {
  const copy = dictionary.contact;
  return (
    <section id="contact" className={cx("section", "section-alt")} aria-labelledby="contact-title">
      <div className="container">
        <div className={styles.narrow}>
          <SectionHead
            id="contact-title"
            eyebrow={copy.eyebrow}
            title={copy.title}
            lead={copy.lead}
          />
          <ContactForm
            locale={locale}
            copy={copy}
            whatsappNumber={whatsappDigits(contact)}
            fallbackHref={whatsappUrl(contact, dictionary.location.whatsappMessage)}
          />
        </div>
      </div>
    </section>
  );
}
