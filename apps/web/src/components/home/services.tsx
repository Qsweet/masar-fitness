import { revealProps } from "@/components/motion/reveal-props";
import type { ProgramId } from "@masar/domain";
import Link from "next/link";
import { Icon, type IconName } from "@/components/ui/icon";
import { PhotoCard } from "@/components/ui/photo-card";
import { SectionHead } from "@/components/ui/section-head";
import { PHOTOS, type PhotoKey } from "@/config/photos";
import type { Dictionary } from "@/i18n/dictionaries";
import type { ServiceView } from "./services-view";
import grid from "./card-grid.module.css";
import styles from "./services.module.css";

const CARD_SIZES = "(min-width: 64rem) 30vw, (min-width: 40rem) 50vw, 100vw";

/** صورة كل برنامج وأيقونة صفه. السباحة بصورة المسبح نفسه. */
export const PROGRAM_LOOK: Readonly<Record<ProgramId, { photo: PhotoKey; icon: IconName }>> = {
  personalTraining: { photo: "coachTalk", icon: "person" },
  rehab: { photo: "consultation", icon: "heart" },
  swimming: { photo: "pool", icon: "waves" },
};

function ServiceCard({
  service,
  dictionary,
}: {
  readonly service: ServiceView;
  readonly dictionary: Dictionary;
}) {
  const { services, photos } = dictionary;
  const look = PROGRAM_LOOK[service.id];
  return (
    <PhotoCard
      photo={{ src: PHOTOS[look.photo], alt: photos[look.photo] }}
      sizes={CARD_SIZES}
      title={service.name}
      line={service.line}
      meta={{ icon: look.icon, text: services.priceOnRequest }}
      note={service.note === "" ? undefined : service.note}
    >
      <div className={styles.actions}>
        <Link
          href={service.href}
          className={styles.ask}
          aria-label={`${services.details}: ${service.name}`}
        >
          {services.details}
          <Icon name="arrow" />
        </Link>
        <a
          href={service.askHref}
          rel="noopener noreferrer"
          className={styles.ask}
          aria-label={`${services.ask}: ${service.name}`}
        >
          <Icon name="chat" />
          {services.ask}
        </a>
      </div>
    </PhotoCard>
  );
}

/**
 * البرامج (تدريب شخصي، تأهيل، سباحة): ثلاث بطاقات بوصف كل برنامج من اللوحة ورابط صفحته. لا سعر معروض:
 * أسعار البرامج لم تدخل الكتالوج بعد، فالاستفسار عبر واتساب.
 */
export function Services({
  dictionary,
  services,
}: {
  readonly dictionary: Dictionary;
  readonly services: readonly ServiceView[];
}) {
  const copy = dictionary.services;
  return (
    <section id="services" className="section" aria-labelledby="services-title">
      <div className="container">
        <SectionHead
          id="services-title"
          eyebrow={copy.eyebrow}
          title={copy.title}
          lead={copy.lead}
        />
        <ul className={grid.grid} {...revealProps("stagger")}>
          {services.map((service) => (
            <ServiceCard key={service.id} service={service} dictionary={dictionary} />
          ))}
        </ul>
      </div>
    </section>
  );
}
