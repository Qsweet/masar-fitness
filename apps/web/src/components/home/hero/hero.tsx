import Image from "next/image";
import { buttonClass } from "@/components/ui/button-link";
import { Icon } from "@/components/ui/icon";
import { GENERATED_MEDIA } from "@/config/generated-media";
import { HERO_VIDEO } from "@/config/media";
import { cx } from "@/lib/cx";
import type { Dictionary } from "@/i18n/dictionaries";
import { HeroLaserContour } from "./hero-laser-contour";
import { VideoDialog } from "./video-dialog";
import styles from "./hero.module.css";

/** معرّف الواجهة. */
const HERO_ID = "top";
/** القسم التالي الذي ينزل إليه مؤشر التمرير */
export const HIGHLIGHTS_ID = "highlights";

/**
 * الواجهة الرئيسية بتصميم Obsidian & Gold: صورة البطل الرياضي على الجانب، والعنوان الصريح المستقيم
 * بالأبيض والذهبي، وفعلان مباشران: اكتشف العضويات، ومشاهدة الفيديو في حوار.
 */
export function Hero({ dictionary }: { readonly dictionary: Dictionary }) {
  const { hero } = dictionary;
  return (
    <section id={HERO_ID} className={styles.hero} aria-labelledby="hero-title">
      <Image
        className={styles.poster}
        src={GENERATED_MEDIA.heroAthlete}
        alt=""
        fill
        preload
        placeholder="blur"
        sizes="100vw"
      />
      <div className={styles.scrim} aria-hidden="true" />
      <HeroLaserContour />
      <div className={cx("container", styles.inner)}>
        <h1 id="hero-title" className={styles.title}>
          <span>{hero.title}</span> <span className={styles.slogan}>{hero.slogan}</span>
        </h1>
        <p className={styles.lead}>{hero.lead}</p>
        <div className={styles.actions}>
          <a href="#plans" className={buttonClass("primary")}>
            {hero.action}
            <Icon name="arrow" />
          </a>
          <VideoDialog video={HERO_VIDEO} labels={hero} />
        </div>
      </div>
    </section>
  );
}
