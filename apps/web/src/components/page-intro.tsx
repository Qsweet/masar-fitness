import type { StaticImageData } from "next/image";
import type { ReactNode } from "react";
import { PhotoBackdrop } from "@/components/ui/photo-backdrop";
import { TrackArc } from "@/components/ui/track-arc";
import { cx } from "@/lib/cx";
import styles from "./page-intro.module.css";

interface PageIntroProps {
  readonly title: string;
  readonly lead: string;
  /** عنصر فوق العنوان، مثل رابط الرجوع. */
  readonly before?: ReactNode;
  /** عناصر بعد السطر التعريفي، مثل تواريخ المقال ومراجعه. */
  readonly children?: ReactNode;
  /** «poster» للعناوين القصيرة (الافتراضي)، و«article» لعنوان مقال طويل: أصغر ومتباعد الأسطر. */
  readonly size?: "poster" | "article";
  /** صورة خلفية زخرفية خلف تظليل أسود (alt فارغ): الرأس يصير شريطًا مصوَّرًا أعلى. */
  readonly photo?: StaticImageData;
  /** موضع الصورة حين تكون الوجوه في أعلاها. */
  readonly photoFocus?: "top" | undefined;
}

/** معرّف رأس الصفحة: شريط الشراء الثابت يظهر بعد أن يغادر الشاشة. */
export const INTRO_ID = "top";

/**
 * رأس الصفحات الداخلية: شريط مضغوط أسود بمضمار في أسفله، عنوان واضح وسطر واحد، وصورة خلفية اختيارية
 * خلف تظليل أسود. فوق الصورة سطح داكن في المظهرين (`data-surface`)، فيبقى النص فاتحًا في النهاري.
 */
export function PageIntro(props: PageIntroProps) {
  const { title, lead, before, children, size = "poster", photo, photoFocus } = props;
  return (
    <section
      id={INTRO_ID}
      className={cx(styles.intro, photo !== undefined && styles.withPhoto)}
      data-surface={photo === undefined ? undefined : "dark"}
    >
      {photo === undefined ? null : <PhotoBackdrop photo={photo} focus={photoFocus} />}
      <TrackArc className={styles.track} />
      <div className={cx("container", styles.inner)}>
        <div className={styles.text}>
          {before === undefined ? null : <div className={styles.before}>{before}</div>}
          <h1 className={cx(styles.title, size === "article" && styles.articleTitle)}>{title}</h1>
          <p className={styles.lead}>{lead}</p>
          {children}
        </div>
      </div>
    </section>
  );
}
