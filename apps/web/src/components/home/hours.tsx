import Link from "next/link";
import { revealProps } from "@/components/motion/reveal-props";
import { ButtonLink } from "@/components/ui/button-link";
import { Icon, IconTile } from "@/components/ui/icon";
import { SectionHead } from "@/components/ui/section-head";
import {
  addressLine,
  directionsUrl,
  whatsappUrl,
  type ClubContact,
} from "@/content/site/club-links";
import type { Dictionary } from "@/i18n/dictionaries";
import { ROUTES } from "@/config/routes";
import { localizedPath, type Locale } from "@/i18n/locales";
import type { HoursRow, HoursView } from "./hours-view";
import styles from "./hours.module.css";

interface BoardProps {
  readonly title: string;
  readonly icon: "dumbbell" | "waves";
  readonly rows: readonly HoursRow[];
}

function Board({ title, icon, rows }: BoardProps) {
  return (
    <table className={styles.board} {...revealProps("fade")}>
      <caption className={styles.caption}>
        <IconTile name={icon} className={styles.tile} />
        {title}
      </caption>
      <tbody>
        {rows.map((row) => (
          <tr key={row.days}>
            <th scope="row">{row.days}</th>
            <td>{row.range}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

interface VisitProps {
  readonly locale: Locale;
  readonly dictionary: Dictionary;
  /** إعداد التواصل المنشور (`club.contact`). */
  readonly contact: ClubContact;
}

/** «زرنا» داخل قسم الأوقات (القرار 175): العنوان والاتجاهات وواتساب. مرساته ‎#contact‎ للروابط القديمة. */
function Visit({ locale, dictionary, contact }: VisitProps) {
  return (
    <div id="contact" className={styles.visit}>
      <p className={styles.address}>
        <IconTile name="pin" />
        <span>
          <strong>{dictionary.contact.visit}</strong>
          <span>{addressLine(contact, locale)}</span>
        </span>
      </p>
      <div className={styles.visitActions}>
        <ButtonLink href={directionsUrl(contact)} external>
          {dictionary.locationPage.directionsAction}
          <Icon name="arrow" />
        </ButtonLink>
        <ButtonLink
          href={whatsappUrl(contact, dictionary.location.whatsappMessage)}
          variant="outline"
          external
        >
          <Icon name="chat" />
          {dictionary.location.whatsapp}
        </ButtonLink>
      </div>
    </div>
  );
}

/**
 * أوقات العمل من إعداد `club.hours` (اللوحة): لوحان، النادي والمسبح، وجدول حقيقي لكل منهما. حين تسري
 * فترة خاصة (رمضان، العيد) تحل أوقاتها محل المعتاد وفوقها سطر باسمها ومداها؛ وفترة «مغلق» سطرها وحده.
 */
export function Hours({
  locale,
  dictionary,
  view,
  contact,
}: VisitProps & {
  readonly view: HoursView;
}) {
  const { hours } = dictionary;
  return (
    <section id="hours" className={"section"} aria-labelledby="hours-title">
      <div className="container">
        <SectionHead
          id="hours-title"
          eyebrow={hours.eyebrow}
          title={hours.title}
          lead={hours.lead}
        />
        {view.notice === null ? null : (
          <p className={styles.special} data-testid="hours-special">
            {view.notice}
          </p>
        )}
        {view.closed ? null : (
          <div className={styles.boards}>
            <Board title={hours.club} icon="dumbbell" rows={view.gym} />
            <Board title={hours.pool} icon="waves" rows={view.pool} />
          </div>
        )}
        <p className={styles.schedule}>
          <Link href={localizedPath(locale, ROUTES.location)}>
            {dictionary.nav.location}
            <Icon name="arrow" />
          </Link>
        </p>
        <ul className={styles.notes}>
          <li>{hours.poolNote}</li>
          <li>{hours.holidayNote}</li>
        </ul>
        <Visit locale={locale} dictionary={dictionary} contact={contact} />
      </div>
    </section>
  );
}
