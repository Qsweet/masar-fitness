import type { PublicCoach } from "@masar/db";
import { MediaPicture } from "@/components/ui/media-picture";
import type { Dictionary } from "@/i18n/dictionaries";
import { fill } from "@/i18n/fill";
import type { Locale } from "@/i18n/locales";
import styles from "./services.module.css";

interface CoachProps {
  readonly locale: Locale;
  readonly text: Dictionary["serviceSales"]["offer"];
}

/** ملف المدرب كما نشره النادي من اللوحة: لا صورة بديلة ولا نبذة مختلقة لحقل فارغ. */
function CoachCard({ coach, locale, text }: CoachProps & { readonly coach: PublicCoach }) {
  const name = coach.name[locale];
  return (
    <article className={styles.coach}>
      {coach.photo === null ? null : (
        <MediaPicture
          image={coach.photo}
          sizes="(min-width: 48rem) 20rem, 90vw"
          alt={fill(text.photoAlt, { name })}
          loading="lazy"
          className={styles.photo}
        />
      )}
      <div className={styles.coachText}>
        <h3 className={styles.name}>{name}</h3>
        {coach.bio[locale] === "" ? null : <p className={styles.muted}>{coach.bio[locale]}</p>}
        {coach.certificates.length === 0 ? null : (
          <>
            <h4 className={styles.small}>{text.certificates}</h4>
            <ul className={styles.certificates}>
              {coach.certificates.map((certificate) => (
                <li key={certificate} dir="auto">
                  {certificate}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </article>
  );
}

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
      <h2 id="coaches-title">{props.text.coachesTitle}</h2>
      <ul className={styles.grid}>
        {coaches.map((coach) => (
          <li key={coach.id}>
            <CoachCard coach={coach} {...props} />
          </li>
        ))}
      </ul>
    </section>
  );
}
