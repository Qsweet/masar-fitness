import { revealProps } from "@/components/motion/reveal-props";
import type { SettingValues } from "@masar/domain";
import type { HoursRow, HoursView } from "@/components/home/hours-view";
import { ButtonLink } from "@/components/ui/button-link";
import { Icon, type IconName } from "@/components/ui/icon";
import {
  addressLine,
  directionsUrl,
  localizedText,
  phoneDisplay,
  phoneHref,
  whatsappUrl,
} from "@/content/site/club-links";
import type { Dictionary } from "@/i18n/dictionaries";
import type { Locale } from "@/i18n/locales";
import type { ReactNode } from "react";
import styles from "./info-pages.module.css";

interface LocationCardsProps {
  readonly locale: Locale;
  readonly dictionary: Dictionary;
  readonly settings: SettingValues;
  readonly hours: HoursView;
}

function Card({
  icon,
  title,
  testId,
  children,
}: {
  readonly icon: IconName;
  readonly title: string;
  readonly testId?: string;
  readonly children: ReactNode;
}) {
  return (
    <section className={styles.card} data-testid={testId}>
      <h2>
        <Icon name={icon} />
        {title}
      </h2>
      {children}
    </section>
  );
}

function AddressCard({ locale, dictionary, settings }: LocationCardsProps) {
  const contact = settings["club.contact"];
  const text = dictionary.locationPage;
  return (
    <Card icon="pin" title={text.addressTitle} testId="location-address">
      <p className={styles.strong}>{addressLine(contact, locale)}</p>
      {contact.plusCode === "" ? null : (
        <p>
          {text.plusCode}:{" "}
          <bdi dir="ltr">
            {contact.plusCode} {contact.locality[locale]}
          </bdi>
        </p>
      )}
      <div className={styles.actions}>
        <ButtonLink href={directionsUrl(contact)} external>
          {text.directionsAction}
          <Icon name="arrow" />
        </ButtonLink>
        <ButtonLink href={contact.mapUrl} variant="outline" external>
          {text.mapAction}
        </ButtonLink>
      </div>
    </Card>
  );
}

function HoursBlock({
  title,
  rows,
}: {
  readonly title: string;
  readonly rows: readonly HoursRow[];
}) {
  return (
    <div>
      <h3>{title}</h3>
      <dl>
        {rows.map((row) => (
          <div key={row.days}>
            <dt>{row.days}</dt>
            <dd>{row.range}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function HoursCard({ dictionary, hours }: LocationCardsProps) {
  const copy = dictionary.hours;
  return (
    <Card icon="clock" title={dictionary.locationPage.hoursTitle} testId="location-hours">
      {hours.notice === null ? null : <p className={styles.strong}>{hours.notice}</p>}
      {hours.closed ? null : (
        <div className={styles.hours}>
          <HoursBlock title={copy.club} rows={hours.gym} />
          <HoursBlock title={copy.pool} rows={hours.pool} />
        </div>
      )}
      <p>{copy.poolNote}</p>
      <p>{copy.holidayNote}</p>
    </Card>
  );
}

function ContactCard({ dictionary, settings }: LocationCardsProps) {
  const contact = settings["club.contact"];
  const text = dictionary.locationPage;
  return (
    <Card icon="phone" title={text.contactTitle}>
      <a href={phoneHref(contact)} className={styles.textLink}>
        {text.call}: <bdi dir="ltr">{phoneDisplay(contact)}</bdi>
      </a>
      <div className={styles.actions}>
        <ButtonLink
          href={whatsappUrl(contact, dictionary.location.whatsappMessage)}
          variant="outline"
          external
        >
          <Icon name="chat" />
          {dictionary.chat}
        </ButtonLink>
      </div>
    </Card>
  );
}

/** ملاحظتا المواقف والوصول: ما أدخله المالك وحده؛ الفارغ لا يُرسم (لا معلومة تُخترع). */
function ArrivalCards({ locale, dictionary, settings }: LocationCardsProps) {
  const page = settings["page.location"];
  const text = dictionary.locationPage;
  const notes = [
    { title: text.parkingTitle, body: localizedText(page.parking, locale), icon: "pin" as const },
    { title: text.arrivalTitle, body: localizedText(page.arrival, locale), icon: "check" as const },
  ].filter((note) => note.body !== "");
  return notes.map((note) => (
    <Card key={note.title} icon={note.icon} title={note.title} testId="location-note">
      <p>{note.body}</p>
    </Card>
  ));
}

/** بطاقات صفحة الموقع: العنوان والخريطة، الأوقات، التواصل، وملاحظات الوصول إن أُدخلت. */
export function LocationCards(props: LocationCardsProps) {
  return (
    <div className={styles.cards} {...revealProps("stagger")}>
      <AddressCard {...props} />
      <HoursCard {...props} />
      <ContactCard {...props} />
      <ArrivalCards {...props} />
    </div>
  );
}
