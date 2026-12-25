import { isMapsUrl, RATING_MIN_COUNT, type SettingValues } from "@masar/domain";
import type { Dictionary } from "@/i18n/dictionaries";
import { fill } from "@/i18n/fill";
import { formatNumber } from "@/i18n/format";

/**
 * سطر تقييم Google قرب زر الاشتراك (القرار 165): «4.5 من 1,903 تقييمًا في جوجل» رابطًا إلى ملف النادي
 * على Google. الرقمان من إعداد `club.rating` والرابط من `club.contact.mapUrl`، فيتغيران من اللوحة.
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

const DUAL = 2;
const FEW_MAX = 10;
const HUNDRED = 100;

/**
 * صيغة المعدود بعرف الموقع في الأعداد (`i18n/count.ts`): 1 مفرد و2 مثنى بلا رقم، و3–10 جمع «تقييمات»،
 * وما فوق العشرة تمييز منصوب «تقييمًا» وهي الصيغة التي أقرّها المالك لـ1,903، والمئات والألوف التامة
 * مضاف إليه مفرد «تقييم» (100، 1,900، 2,000). الإنجليزية تكتب صيغها كلها جمعًا إلا الواحد.
 */
export function ratingCountForm(count: number): CountForm {
  if (count === 1) {
    return "one";
  }
  if (count === DUAL) {
    return "two";
  }
  if (count <= FEW_MAX) {
    return "few";
  }
  return count % HUNDRED === 0 ? "round" : "many";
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
