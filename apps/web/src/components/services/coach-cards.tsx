import type { PublicCoach } from "@masar/db";
import { Icon } from "@/components/ui/icon";
import { MediaPicture } from "@/components/ui/media-picture";
import type { Dictionary } from "@/i18n/dictionaries";
import { fill } from "@/i18n/fill";
import type { Locale } from "@/i18n/locales";
import { whenOf } from "./picker-view";
import styles from "./coaches.module.css";

interface CoachProps {
  readonly locale: Locale;
  readonly text: Dictionary["serviceSales"]["offer"];
  readonly nextSlots: ReadonlyMap<string, Date>;
  /** «{day}، {time}» بفاصلة اللغة. */
  readonly dayTime: string;
}

/** ملف المدرب كما نشره النادي من اللوحة: لا صورة بديلة ولا نبذة مختلقة لحقل فارغ. */
function Coach({
  coach,
  locale,
  text,
  nextSlots,
  dayTime,
}: CoachProps & { readonly coach: PublicCoach }) {
  const name = coach.name[locale];
  const next = nextSlots.get(coach.id);
  const when = next === undefined ? null : fill(dayTime, whenOf(next, locale));
  return (
    <>
      {coach.photo === null ? null : (
        <MediaPicture
          image={coach.photo}
          sizes="(min-width: 64rem) 16rem, (min-width: 44rem) 45vw, 90vw"
          alt={fill(text.photoAlt, { name })}
          loading="lazy"
          className={styles.photo}
        />
      )}
      <h3>{name}</h3>
      {coach.bio[locale] === "" ? null : <p className={styles.muted}>{coach.bio[locale]}</p>}
      {coach.certificates.length === 0 ? null : (
        <div className={styles.muted}>
          <h4>{text.certificates}</h4>
          <ul className={styles.certificates}>
            {coach.certificates.map((certificate) => (
              <li key={certificate} dir="auto">
                {certificate}
              </li>
            ))}
          </ul>
        </div>
      )}
      {when === null ? null : (
        <p className={styles.next}>
          <Icon name="calendar" />
          <span>
            <small>{text.nextSlot}</small> {when}
          </span>
        </p>
      )}
    </>
  );
}

/** المدربون في لوح واحد: من يدربك وأقرب موعد عنده الآن. */
export function CoachCards({
  coaches,
  ...props
}: CoachProps & { readonly coaches: readonly PublicCoach[] }) {
  if (coaches.length === 0) {
    return null;
  }
  return (
    <section
      aria-labelledby="coaches-title"
      className={styles.section}
      data-testid="service-coaches"
    >
      <div>
        <h2 id="coaches-title">{props.text.coachesTitle}</h2>
        <p className={styles.muted}>{props.text.coachesLead}</p>
      </div>
      <ul className={styles.list}>
        {coaches.map((coach) => (
          <li key={coach.id}>
            <Coach coach={coach} {...props} />
          </li>
        ))}
      </ul>
    </section>
  );
}
