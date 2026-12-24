import { revealProps } from "@/components/motion/reveal-props";
import Image from "next/image";
import Link from "next/link";
import { PROGRAM_LOOK } from "@/components/home/services";
import { ButtonLink } from "@/components/ui/button-link";
import { Icon } from "@/components/ui/icon";
import { PHOTOS } from "@/config/photos";
import { ROUTES } from "@/config/routes";
import type { Dictionary } from "@/i18n/dictionaries";
import { localizedPath, type Locale } from "@/i18n/locales";
import { cx } from "@/lib/cx";
import { softPlaceholder } from "@/lib/soft-placeholder";
import type { ProgramPageView } from "./program-view";
import styles from "./info-pages.module.css";

interface ProgramBodyProps {
  readonly view: ProgramPageView;
  readonly locale: Locale;
  readonly dictionary: Dictionary;
}

function Includes({ view, dictionary }: ProgramBodyProps) {
  if (view.points.length === 0) {
    return null;
  }
  return (
    <section className={styles.card} data-testid="program-points">
      <h2>{dictionary.programs.includesTitle}</h2>
      <ul className={styles.points}>
        {view.points.map((point, index) => (
          <li key={index}>
            <Icon name="check" />
            <span>{point}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** السعر والحجز: لا رقم معروض؛ السعر عند التواصل، وزر واتساب برسالة تسمّي البرنامج. */
function Booking({ view, locale, dictionary }: ProgramBodyProps) {
  const text = dictionary.programs;
  return (
    <section className={styles.card} data-testid="program-price">
      <h2>{text.priceTitle}</h2>
      <p>{text.priceOnRequest}</p>
      <div className={styles.actions}>
        <ButtonLink href={view.askHref} external>
          <Icon name="chat" />
          {text.ask}
        </ButtonLink>
      </div>
      <Link href={localizedPath(locale, ROUTES.location)} className={styles.textLink}>
        {text.locationLink}
      </Link>
    </section>
  );
}

function OtherPrograms({ view, dictionary }: ProgramBodyProps) {
  return (
    <section className={styles.card}>
      <h2>{dictionary.programs.otherTitle}</h2>
      <ul className={styles.points}>
        {view.others.map((other) => (
          <li key={other.id}>
            <Icon name="arrow" />
            <Link href={other.href} className={styles.textLink}>
              {other.name}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** جسم صفحة البرنامج: صورته، وتنبيهه إن وُجد، وماذا يشمل، والسعر والحجز، والبرامج الأخرى. */
export function ProgramBody(props: ProgramBodyProps) {
  const { view, dictionary } = props;
  const look = PROGRAM_LOOK[view.id];
  return (
    <div className={cx("container", styles.body)}>
      {view.note === "" ? null : (
        <p className={cx(styles.note, styles.narrow)} data-testid="program-note">
          {view.note}
        </p>
      )}
      <div className={styles.cards} {...revealProps("stagger")}>
        <div className={styles.media}>
          <Image
            src={PHOTOS[look.photo]}
            alt={dictionary.photos[look.photo]}
            fill
            placeholder={softPlaceholder(PHOTOS[look.photo])}
            sizes="(min-width: 64rem) 40vw, 100vw"
          />
        </div>
        <Includes {...props} />
        <Booking {...props} />
        <OtherPrograms {...props} />
      </div>
    </div>
  );
}
