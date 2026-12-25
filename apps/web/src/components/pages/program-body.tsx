import { revealProps } from "@/components/motion/reveal-props";
import Image from "next/image";
import Link from "next/link";
import { PROGRAM_LOOK } from "@/components/home/services";
import { ButtonLink } from "@/components/ui/button-link";
import { Icon } from "@/components/ui/icon";
import { PHOTOS } from "@/config/photos";
import { articlePath, ROUTES } from "@/config/routes";
import type { programGuides } from "@/content/blog/visibility";
import type { Dictionary } from "@/i18n/dictionaries";
import { localizedPath, type Locale } from "@/i18n/locales";
import { cx } from "@/lib/cx";
import { softPlaceholder } from "@/lib/soft-placeholder";
import type { ProgramPageView } from "./program-view";
import styles from "./info-pages.module.css";

interface ProgramBodyProps {
  readonly view: ProgramPageView;
  readonly guides: ReturnType<typeof programGuides>;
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

/** مقالات النادي المربوطة بالبرنامج، بخلاصتها: جواب أول أسئلة من يفكر فيه. لا مقال ⇒ لا قسم. */
function Guides({ guides, locale, dictionary }: ProgramBodyProps) {
  if (guides.length === 0) {
    return null;
  }
  return (
    <section
      aria-labelledby="program-guides"
      className={styles.guides}
      data-testid="program-guides"
    >
      <h2 id="program-guides">{dictionary.programs.guidesTitle}</h2>
      <ul className={styles.cards}>
        {guides.map(({ slug, translation }) => (
          <li key={slug} className={styles.card}>
            <h3>
              <Link href={localizedPath(locale, articlePath(slug))} className={styles.textLink}>
                {translation.title}
              </Link>
            </h3>
            <p>{translation.summary ?? translation.description}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** جسم صفحة البرنامج: صورته، وتنبيهه، وماذا يشمل، والسعر والحجز، والبرامج الأخرى، ثم أدلته. */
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
      <Guides {...props} />
    </div>
  );
}
