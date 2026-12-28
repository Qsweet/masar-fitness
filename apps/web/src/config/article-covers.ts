import type { StaticImageData } from "next/image";
import beginnerWeightTrainingPlan3Days from "@/assets/articles/beginner-weight-training-plan-3-days.jpg";
import bellyFatExercisesTruth from "@/assets/articles/belly-fat-exercises-truth.jpg";
import type { Locale } from "@/i18n/locales";

export interface ArticleCover {
  readonly image: StaticImageData;
  readonly alt: Readonly<Record<Locale, string>>;
}

/**
 * غلاف كل مقال بالرابط (القرار 212): صور مصمَّمة بهوية النادي (أسود ومضمار وأصفر واحد) تمثّل موضوع المقال،
 * بلا أشخاص ولا كتابة، 1536×864 باسم الرابط. ليست صور النادي، فلا تُستعمل وصفًا لمرافقه.
 * غلاف يُرفع من اللوحة يحل محلها، ومقال بلا غلاف يعود إلى صورة موضوعه (`blog-photos.ts`).
 */
const COVERS: Readonly<Record<string, ArticleCover>> = {
  "beginner-weight-training-plan-3-days": {
    image: beginnerWeightTrainingPlan3Days,
    alt: {
      ar: "ثلاثة دمبلز تتدرج من الأصغر إلى الأكبر، وآخرها أصفر، على أرضية مضمار سوداء",
      en: "Three dumbbells growing from small to large, the last one yellow, on a black track floor",
    },
  },
  "belly-fat-exercises-truth": {
    image: bellyFatExercisesTruth,
    alt: {
      ar: "عجلة تمارين البطن يلتف حولها شريط قياس أصفر على أرضية مضمار سوداء",
      en: "An ab wheel wrapped in a yellow measuring tape on a black track floor",
    },
  },
};

export function articleCover(slug: string): ArticleCover | undefined {
  return Object.hasOwn(COVERS, slug) ? COVERS[slug] : undefined;
}
