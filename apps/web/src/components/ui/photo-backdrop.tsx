import Image, { type StaticImageData } from "next/image";
import styles from "./photo-backdrop.module.css";
import { cx } from "@/lib/cx";
import { softPlaceholder } from "@/lib/soft-placeholder";

/**
 * صورة خلفية زخرفية (alt فارغ) تملأ حاويتها الموضوعة خلف تظليل أسود من جهة النص، لرؤوس الصفحات
 * المصوَّرة. الحاوية تحتاج position: relative وisolation: isolate. تُحمَّل أولًا وبأولوية عالية لأنها
 * في أعلى الصفحة وهي عنصر LCP: بلا `fetchPriority` ينزّلها المتصفح بعد الخطوط والسكربتات.
 */
export function PhotoBackdrop({
  photo,
  focus,
}: {
  readonly photo: StaticImageData;
  /** «top» لصورة وجوهها في أعلاها، فلا يقصها الشريط العريض. */
  readonly focus?: "top" | undefined;
}) {
  return (
    <>
      <Image
        className={cx(styles.photo, focus === "top" && styles.top)}
        src={photo}
        alt=""
        fill
        preload
        fetchPriority="high"
        placeholder={softPlaceholder(photo)}
        sizes="100vw"
      />
      <div className={styles.scrim} aria-hidden="true" />
    </>
  );
}
