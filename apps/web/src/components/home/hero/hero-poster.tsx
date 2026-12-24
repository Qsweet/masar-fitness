import { getImageProps } from "next/image";
import type { ClubVideo } from "@/config/media";
import { softPlaceholder } from "@/lib/soft-placeholder";
import styles from "./hero.module.css";

/** الواجهة تملأ شاشة الهاتف طولًا: يكفيها وسط الصورة (828×1080) ويغطيها بالقص نفسه الذي كانت تقصه الشاشة. */
const PORTRAIT_MEDIA = "(max-width: 480px) and (max-aspect-ratio: 7/10)";
/** عرض القص المرسوم من ارتفاع الواجهة (828/1080)، وهو أعرض من الشاشة لأنها أطول منه. */
const PORTRAIT_SIZES = "77vh";
/** وعلى ما سواه عرض الشاشة، ولا يقل عن عرض الصورة حين يحدده ارتفاع الواجهة (46rem × 16/9). */
const LANDSCAPE_SIZES = "max(100vw, 82rem)";

/** يُسقط من `srcSet` كل عرض يفوق الملف: Next يعلنه بالبكسلات نفسها، فيحسب المتصفح كثافة ليست فيه. */
function withinSource(srcSet: string | undefined, width: number): string | undefined {
  return srcSet
    ?.split(", ")
    .filter((candidate) => Number(/ (\d+)w$/.exec(candidate)?.[1]) <= width)
    .join(", ");
}

/**
 * الصورة الثابتة خلف الواجهة، وهي عنصر LCP: `fetchPriority="high"` كي لا تنتظر الخطوط والسكربتات، ومصدران
 * بقصّين من الإطار نفسه. المتصفح يجدها في HTML مباشرةً (picture) فلا حاجة إلى رابط تحميل مسبق.
 */
export function HeroPoster({ video }: { readonly video: ClubVideo }) {
  const common = { alt: "", fill: true, loading: "eager", fetchPriority: "high" } as const;
  const { props: portrait } = getImageProps({
    ...common,
    src: video.posterPortrait,
    sizes: PORTRAIT_SIZES,
  });
  const { props: landscape } = getImageProps({
    ...common,
    src: video.poster,
    sizes: LANDSCAPE_SIZES,
    placeholder: softPlaceholder(video.poster),
    className: styles.poster,
  });
  return (
    <picture className={styles.picture}>
      <source
        media={PORTRAIT_MEDIA}
        srcSet={withinSource(portrait.srcSet, video.posterPortrait.width)}
        sizes={PORTRAIT_SIZES}
      />
      <img {...landscape} srcSet={withinSource(landscape.srcSet, video.poster.width)} alt="" />
    </picture>
  );
}
