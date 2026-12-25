import { revealProps } from "@/components/motion/reveal-props";
import type { ReactNode } from "react";
import { ButtonLink } from "@/components/ui/button-link";
import { Icon, IconTile, type IconName } from "@/components/ui/icon";
import { SectionHead } from "@/components/ui/section-head";
import {
  addressLine,
  directionsUrl,
  phoneDisplay,
  phoneHref,
  whatsappDigits,
  whatsappUrl,
  type ClubContact,
} from "@/content/site/club-links";
import type { Dictionary } from "@/i18n/dictionaries";
import type { Locale } from "@/i18n/locales";
import { cx } from "@/lib/cx";
import { ContactForm } from "./contact-form";
import type { HoursView } from "./hours-view";
import styles from "./contact.module.css";

interface ContactProps {
  readonly locale: Locale;
  readonly dictionary: Dictionary;
  /** إعداد التواصل المنشور (`club.contact`): العنوان والهاتف وواتساب والخريطة. */
  readonly contact: ClubContact;
  /** الأوقات السارية اليوم (`club.hours`). */
  readonly hours: HoursView;
}

function InfoCard({
  icon,
  title,
  children,
}: {
  readonly icon: IconName;
  readonly title: string;
  readonly children: ReactNode;
}) {
  return (
    <li className={styles.info}>
      <IconTile name={icon} />
      <h3 className={styles.infoTitle}>{title}</h3>
      <div className={styles.infoBody}>{children}</div>
    </li>
  );
}

function HoursCard({ dictionary, hours }: Pick<ContactProps, "dictionary" | "hours">) {
  return (
    <InfoCard icon="clock" title={dictionary.contact.hours}>
      {hours.notice === null ? null : <p>{hours.notice}</p>}
      <dl className={styles.hoursList}>
        {hours.gym.map((row) => (
          <div key={row.days}>
            <dt>{row.days}</dt>
            <dd>{row.range}</dd>
          </div>
        ))}
      </dl>
    </InfoCard>
  );
}

/** بطاقات المعلومات: العنوان، والهاتف وواتساب، والبريد حين أُدخل، والأوقات السارية. */
function InfoCards({ locale, dictionary, contact, hours }: ContactProps) {
  const { contact: copy, location } = dictionary;
  return (
    <ul className={styles.infos} {...revealProps("stagger")}>
      <InfoCard icon="pin" title={copy.visit}>
        <p>{addressLine(contact, locale)}</p>
      </InfoCard>
      <InfoCard icon="phone" title={copy.call}>
        <a href={phoneHref(contact)}>
          <bdi dir="ltr">{phoneDisplay(contact)}</bdi>
        </a>
        <a href={whatsappUrl(contact, location.whatsappMessage)} rel="noopener noreferrer">
          {location.whatsapp}
        </a>
      </InfoCard>
      {contact.email === "" ? null : (
        <InfoCard icon="mail" title={copy.email}>
          <a href={`mailto:${contact.email}`}>
            <bdi>{contact.email}</bdi>
          </a>
        </InfoCard>
      )}
      <HoursCard dictionary={dictionary} hours={hours} />
    </ul>
  );
}

/** بطاقة الخريطة: رسم شبكي مرسوم بـCSS ودبوس، ورابط إلى خرائط Google (لا تضمين لطرف ثالث). */
function MapCard({ dictionary, contact }: Pick<ContactProps, "dictionary" | "contact">) {
  return (
    <div className={styles.map}>
      <span className={styles.pin} aria-hidden="true">
        <Icon name="pin" />
      </span>
      <p className={styles.mapTitle}>{dictionary.contact.mapTitle}</p>
      <ButtonLink href={directionsUrl(contact)} external>
        {dictionary.location.directions}
        <Icon name="arrow" />
      </ButtonLink>
    </div>
  );
}

/** «تواصل معنا»: نموذج يفتح واتساب برسالة جاهزة، وبطاقات المعلومات، وبطاقة الخريطة. */
export function Contact(props: ContactProps) {
  const { dictionary } = props;
  const { contact } = dictionary;
  const chatHref = whatsappUrl(props.contact, dictionary.location.whatsappMessage);
  return (
    <section id="contact" className="section" aria-labelledby="contact-title">
      <div className="container">
        <SectionHead
          id="contact-title"
          eyebrow={contact.eyebrow}
          title={contact.title}
          lead={contact.lead}
        />
        <div className={styles.layout}>
          <ContactForm
            locale={props.locale}
            copy={contact}
            whatsappNumber={whatsappDigits(props.contact)}
            fallbackHref={chatHref}
          />
          <div className={cx(styles.side)}>
            <InfoCards {...props} />
            <MapCard dictionary={dictionary} contact={props.contact} />
          </div>
        </div>
      </div>
    </section>
  );
}
