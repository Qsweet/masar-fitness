import { normalizeForMatch, type BlogTopic } from "@masar/domain";
import type { Cover } from "./doc";

/**
 * الصورة (القرار 135): صورة حقيقية من مكتبة النادي بوسومها، لا توليد صور في هذه المرحلة. تُختار الصورة
 * التي تشترك وسومها أكثر مع الكلمة المفتاحية وموضوع المدونة؛ لا تشابه ⇒ بلا غلاف.
 */
export interface TaggedImage {
  readonly id: string;
  readonly tags: readonly string[];
  readonly altAr: string;
}

/** كلمات موضوع المدونة كما يسمّيه الموظف في الوسوم (عربي وإنجليزي). */
const TOPIC_WORDS: Readonly<Record<BlogTopic, readonly string[]>> = {
  choosing: ["اشتراك", "membership"],
  training: ["تمرين", "تدريب", "training", "workout"],
  recovery: ["استشفاء", "تعافي", "recovery", "مسبح", "pool"],
  nutrition: ["تغذية", "nutrition", "غذاء"],
};

function score(image: TaggedImage, words: ReadonlySet<string>): number {
  return image.tags.filter((tag) => words.has(normalizeForMatch(tag))).length;
}

export function pickCover(
  images: readonly TaggedImage[],
  input: { readonly keyword: string; readonly topic: BlogTopic },
): Cover | null {
  const words = new Set(
    [...normalizeForMatch(input.keyword).split(" "), ...TOPIC_WORDS[input.topic]].map(normalizeForMatch),
  );
  let best: TaggedImage | null = null;
  let bestScore = 0;
  for (const image of images) {
    const current = score(image, words);
    if (current > bestScore && image.altAr.trim() !== "") {
      best = image;
      bestScore = current;
    }
  }
  return best === null ? null : { assetId: best.id, alt: best.altAr };
}
