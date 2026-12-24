import Image, { type StaticImageData } from "next/image";
import styles from "./photo-backdrop.module.css";
import { softPlaceholder } from "@/lib/soft-placeholder";

/**
 * صورة خلفية زخرفية (alt فارغ) تملأ حاويتها الموضوعة خلف تظليل أسود من جهة النص، لرؤوس الصفحات
 * المصوَّرة. الحاوية تحتاج position: relative وisolation: isolate. تُحمَّل أولًا وبأولوية عالية لأنها
 * في أعلى الصفحة وهي عنصر LCP: بلا `fetchPriority` ينزّلها المتصفح بعد الخطوط والسكربتات.
 */
export function PhotoBackdrop({ photo }: { readonly photo: StaticImageData }) {
  return (
    <>
      <Image
        className={styles.photo}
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
