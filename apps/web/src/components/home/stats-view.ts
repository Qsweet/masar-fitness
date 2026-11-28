import type { SettingValues } from "@masar/domain";
import type { Dictionary } from "@/i18n/dictionaries";
import type { RatingView } from "./home-view";

/**
 * خانات شريط الأرقام جاهزة للعرض (القراران 101 و113): القيم من إعدادَي `club.facts` و`club.rating`
 * المنشورين وحدهما. ما لم يُدخل لا خانة له: التقييم وعدد مراجعاته معًا أو لا شيء (`ratingView` لا يرجعه
 * إلا بقيمته وعدده وتاريخه)، وعدد الأجهزة وسنة التأسيس كلٌّ بقيمته. هنا شكل العرض فقط: ما يُعدّ تصاعديًا،
 * وما يسبق الرقم أو يلحقه، وأي خانتين مصدرهما Google.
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

export interface StatsInput {
  readonly dictionary: Dictionary;
  readonly facts: SettingValues["club.facts"];
  /** null حتى يدخل المالك تقييم Google بعدده وتاريخه. */
  readonly rating: RatingView | null;
}

const COUNT_PLACEHOLDER = "{count}";
const PLAIN = { prefix: "", suffix: "" } as const;

/** «+{count}» أو «{count}+» ← ما قبل الرقم وما بعده، ليُنسَّق كلٌّ وحده. */
function affixes(template: string): { prefix: string; suffix: string } {
  const [prefix = "", suffix = ""] = template.split(COUNT_PLACEHOLDER);
  return { prefix, suffix };
}

/** هدف العدّ لعدد صحيح مكتوب («1,841»، «60»)، أو null لنص ليس عددًا موجبًا (فيبقى ثابتًا). */
function wholeCount(text: string): StatView["count"] {
  const value = Number(text.replaceAll(",", ""));
  return Number.isInteger(value) && value > 0 ? { to: value, decimals: 0 } : null;
}

function googleStats(rating: RatingView, stats: Dictionary["stats"]): StatView[] {
  return [
    {
      id: "rating",
      label: stats.rating,
      text: rating.value,
      // التقييم بجانب نجومه: قيمة عابرة («2.0» بجوار أربع نجوم ونصف) كانت ستعرض تقييمًا غير صحيح
      count: null,
      ...PLAIN,
      fromGoogle: true,
    },
    {
      id: "reviews",
      label: stats.reviews,
      text: rating.countValue,
      count: wholeCount(rating.countValue),
      ...PLAIN,
      fromGoogle: true,
    },
  ];
}

export function statViews({ dictionary, facts, rating }: StatsInput): StatView[] {
  const { stats, about } = dictionary;
  const founded: StatView[] =
    facts.foundedYear === ""
      ? []
      : [
          {
            id: "founded",
            label: stats.founded,
            text: facts.foundedYear,
            count: null,
            ...PLAIN,
            fromGoogle: false,
          },
        ];
  const machines: StatView[] =
    facts.machinesOver === ""
      ? []
      : [
          {
            id: "machines",
            label: stats.machines,
            text: facts.machinesOver,
            count: wholeCount(facts.machinesOver),
            ...affixes(about.statValue),
            fromGoogle: false,
          },
        ];
  return [...founded, ...(rating === null ? [] : googleStats(rating, stats)), ...machines];
}

/** نسبة امتلاء صف النجوم من 0 إلى 1: 4.5 من 5 ← 0.9. قيمة غير رقمية ← بلا امتلاء. */
export function starsFillRatio(rating: RatingView): number {
  const ratio = Number(rating.value) / rating.outOf;
  return Number.isFinite(ratio) ? Math.min(1, Math.max(0, ratio)) : 0;
}
