import { isMapsUrl, RATING_MIN_COUNT, type SettingValues } from "@masar/domain";
import type { Dictionary } from "@/i18n/dictionaries";
import { fill } from "@/i18n/fill";
import { formatNumber } from "@/i18n/format";

/**
 * سطر تقييم Google قرب زر الاشتراك (القرار 165): «4.5 في جوجل · عدد التقييمات 1,903» رابطًا إلى ملف
 * النادي على Google. الرقمان من إعداد `club.rating` والرابط من `club.contact.mapUrl`، فيتغيران من اللوحة.
 */
export interface RatingLineView {
  readonly text: string;
  /** ملف النادي على Google. */
  readonly href: string;
  /** تلميح «يفتح في لسان جديد» لقارئ الشاشة. */
  readonly newTab: string;
}

type RatingLineForms = Dictionary["reviews"]["line"];
type CountForm = Exclude<keyof RatingLineForms, "newTab">;

/** خانة عشرية واحدة من 1.0 إلى 5.0، كما تحفظها اللوحة. */
const RATING_PATTERN = /^(?:[1-4]\.\d|5\.0)$/;
const COUNT_PATTERN = /^[1-9]\d*$/;

/**
 * صيغة النص بعدده: العربية التي أقرّها المالك «عدد التقييمات {count}» تصح لكل عدد، فصيغتاها نص واحد؛
 * والإنجليزية مفرد للواحد وجمع لغيره.
 */
export function ratingCountForm(count: number): CountForm {
  return count === 1 ? "one" : "other";
}

/** null ما لم يفعّل المالك السطر بتقييم وعدد صالحين ورابط خرائط: لا سطر برقم ناقص أو بلا مصدره. */
export function ratingLine(
  settings: Pick<SettingValues, "club.rating" | "club.contact">,
  dictionary: Dictionary,
): RatingLineView | null {
  const rating = settings["club.rating"];
  const href = settings["club.contact"].mapUrl;
  const count = Number(rating.count);
  const valid =
    rating.showLine &&
    RATING_PATTERN.test(rating.value) &&
    COUNT_PATTERN.test(rating.count) &&
    Number.isSafeInteger(count) &&
    count >= RATING_MIN_COUNT &&
    isMapsUrl(href);
  if (!valid) {
    return null;
  }
  const { line } = dictionary.reviews;
  return {
    text: fill(line[ratingCountForm(count)], {
      value: rating.value,
      count: formatNumber(count),
    }),
    href,
    newTab: line.newTab,
  };
}
