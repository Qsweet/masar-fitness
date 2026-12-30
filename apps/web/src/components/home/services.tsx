import { revealProps } from "@/components/motion/reveal-props";
import type { ProgramId } from "@masar/domain";
import Image from "next/image";
import Link from "next/link";
import { BidiText } from "@/components/ui/bidi-text";
import { Icon, type IconName } from "@/components/ui/icon";
import { SectionHead } from "@/components/ui/section-head";
import { PHOTOS, type PhotoKey } from "@/config/photos";
import type { Dictionary } from "@/i18n/dictionaries";
import { softPlaceholder } from "@/lib/soft-placeholder";
import type { ServiceView } from "./services-view";
import styles from "./services.module.css";

/** صورة كل برنامج وأيقونة صفه. السباحة بصورة المسبح نفسه. */
export const PROGRAM_LOOK: Readonly<Record<ProgramId, { photo: PhotoKey; icon: IconName }>> = {
  personalTraining: { photo: "coachTalk", icon: "person" },
  rehab: { photo: "consultation", icon: "heart" },
  swimming: { photo: "pool", icon: "waves" },
};

/** صور صفحة البرنامج حين تكفي: رأسها ومعرضها (القرار 218). برنامج بلا سطر هنا تبقى صفحته كما هي. */
export const PROGRAM_PHOTOS: Readonly<
  Partial<Record<ProgramId, { hero: PhotoKey; gallery: readonly PhotoKey[] }>>
> = {
  swimming: {
    hero: "poolWide",
    gallery: ["poolReflection", "pool", "poolLadder", "gogglesWater", "gogglesDeck"],
  },
};

/** بطاقة صغيرة (القرار 175): صورة مصغرة بجانب الاسم، ثم الوصف والتنبيه ورابط صفحة البرنامج. */
function ServiceCard({
  service,
  dictionary,
}: {
  readonly service: ServiceView;
  readonly dictionary: Dictionary;
}) {
  const { services, photos } = dictionary;
  const look = PROGRAM_LOOK[service.id];
  const photo = PHOTOS[look.photo];
  return (
    <li className={styles.card}>
      <div className={styles.thumb}>
        <Image
          src={photo}
          alt={photos[look.photo]}
          fill
          placeholder={softPlaceholder(photo)}
          sizes="6rem"
        />
      </div>
      <div className={styles.head}>
        <h3 className={styles.name}>{service.name}</h3>
      </div>
      <div className={styles.text}>
        <p>
          <BidiText text={service.line} />
        </p>
        {service.note === "" ? null : <p className={styles.note}>{service.note}</p>}
      </div>
      <div className={styles.foot}>
        <p className={styles.price}>
          <Icon name={look.icon} />
          {services.priceOnRequest}
        </p>
        <Link
          href={service.href}
          className={styles.ask}
          aria-label={`${services.details}: ${service.name}`}
        >
          {services.details}
          <Icon name="arrow" />
        </Link>
      </div>
    </li>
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
        <ul className={styles.list} {...revealProps("stagger")}>
          {services.map((service) => (
            <ServiceCard key={service.id} service={service} dictionary={dictionary} />
          ))}
        </ul>
      </div>
    </section>
  );
}
