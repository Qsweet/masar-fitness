import { CLUB_FACTS, GOOGLE_RATING } from "@/config/club-facts";
import type { Dictionary } from "@/i18n/dictionaries";
import { fill } from "@/i18n/fill";
import { formatNumber } from "@/i18n/format";
import type { RatingView } from "./home-view";

/**
 * خانات شريط الأرقام جاهزة للعرض (القرار S12): القيم من مصدرها القائم (`config/club-facts.ts`) كما هي،
 * بلا رقم جديد. هنا شكل العرض فقط: ما يُعدّ تصاعديًا وبكم خانة عشرية، وما يسبق الرقم أو يلحقه، وأي
 * خانتين مصدرهما Google.
 */
export interface StatView {
  readonly id: "founded" | "rating" | "reviews" | "machines";
  readonly label: string;
  /** الرقم كما يُكتب في HTML: القيمة النهائية */
  readonly text: string;
  /** هدف العدّ التصاعدي، أو null لرقم ثابت (السنة لا تُعدّ من الصفر، والتقييم لا يُعرض بقيمة عابرة) */
  readonly count: { readonly to: number; readonly decimals: number } | null;
  readonly prefix: string;
  readonly suffix: string;
  /** من أرقام Google: يحمل وسم المصدر ويرتبط بسطر التاريخ */
  readonly fromGoogle: boolean;
}

const COUNT_PLACEHOLDER = "{count}";
const TENTHS = 10;

/** «+{count}» أو «{count}+» ← ما قبل الرقم وما بعده، ليُنسَّق كلٌّ وحده. */
function affixes(template: string): { prefix: string; suffix: string } {
  const [prefix = "", suffix = ""] = template.split(COUNT_PLACEHOLDER);
  return { prefix, suffix };
}

export function statViews(dictionary: Dictionary, rating: RatingView): StatView[] {
  const { stats, about } = dictionary;
  const plain = { prefix: "", suffix: "" };
  return [
    {
      id: "founded",
      label: stats.founded,
      text: String(CLUB_FACTS.foundedYear),
      count: null,
      ...plain,
      fromGoogle: false,
    },
    {
      id: "rating",
      label: stats.rating,
      text: rating.value,
      // التقييم بجانب نجومه: قيمة عابرة («2.0» بجوار أربع نجوم ونصف) كانت ستعرض تقييمًا غير صحيح
      count: null,
      ...plain,
      fromGoogle: true,
    },
    {
      id: "reviews",
      label: stats.reviews,
      text: formatNumber(GOOGLE_RATING.count),
      count: { to: GOOGLE_RATING.count, decimals: 0 },
      ...plain,
      fromGoogle: true,
    },
    {
      id: "machines",
      label: stats.machines,
      text: String(CLUB_FACTS.machinesOver),
      count: { to: CLUB_FACTS.machinesOver, decimals: 0 },
      ...affixes(fill(about.statValue, { count: COUNT_PLACEHOLDER })),
      fromGoogle: false,
    },
  ];
}

/** نسبة امتلاء صف النجوم من 0 إلى 1: 4.5 من 5 ← 0.9. */
export function starsFillRatio(): number {
  return GOOGLE_RATING.tenths / TENTHS / GOOGLE_RATING.outOf;
}
