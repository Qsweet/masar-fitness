import { revealProps } from "@/components/motion/reveal-props";
import type { SettingValues } from "@masar/domain";
import Image from "next/image";
import { BidiText } from "@/components/ui/bidi-text";
import { IconTile, type IconName } from "@/components/ui/icon";
import { SectionHead } from "@/components/ui/section-head";
import { PHOTOS } from "@/config/photos";
import type { Dictionary } from "@/i18n/dictionaries";
import { fill } from "@/i18n/fill";
import { cx } from "@/lib/cx";
import { softPlaceholder } from "@/lib/soft-placeholder";
import styles from "./about.module.css";

/** أيقونة كل ميزة بترتيب القاموس (about.features). */
const FEATURE_ICONS: readonly IconName[] = ["dumbbell", "users", "waves", "flame"];

/**
 * «من نحن»: صورة مستديرة، وبجانبها العنوان والفقرتان وأربع مزايا بأيقونات. سنة التأسيس من إعداد
 * `club.facts`، وبطاقة عدد الأجهزة تظهر حين يدخله المالك وحده (لم يُؤكَّد بعد).
 */
export function About({
  dictionary,
  facts,
}: {
  readonly dictionary: Dictionary;
  readonly facts: SettingValues["club.facts"];
}) {
  const { about, photos } = dictionary;
  return (
    <section id="about" className="section" aria-labelledby="about-title">
      <div className={cx("container", styles.inner)}>
        <div className={styles.visual} {...revealProps("fade-up")}>
          <div className={styles.photo}>
            <Image
              src={PHOTOS.coachFloor}
              alt={photos.coachFloor}
              fill
              placeholder={softPlaceholder(PHOTOS.coachFloor)}
              sizes="(min-width: 64rem) 45vw, 100vw"
            />
          </div>
          {facts.machinesOver === "" ? null : (
            <p className={styles.stat}>
              <strong dir="ltr">{fill(about.statValue, { count: facts.machinesOver })}</strong>
              <span>{about.statLabel}</span>
            </p>
          )}
        </div>
        <div className={styles.text}>
          <SectionHead id="about-title" eyebrow={about.eyebrow} title={about.title} start />
          {about.paragraphs.map((paragraph) => (
            <p key={paragraph} className={styles.paragraph}>
              <BidiText text={fill(paragraph, { year: facts.foundedYear })} />
            </p>
          ))}
          <ul className={styles.features}>
            {about.features.map((feature, index) => (
              <li key={feature.title}>
                <IconTile name={FEATURE_ICONS[index] ?? "check"} />
                <span>
                  <strong>{feature.title}</strong>
                  <span>
                    <BidiText text={feature.line} />
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
