/**
 * بيانات إطلاق باقات 2027 (القرار 186): المسودات السبع التي أنشأها استيراد الأسعار، ونصوصها. السعر والمدة من
 * `price-import-data.ts` وحده فلا يُكتب رقم مرتين. النصوص حقائق من المدة والمرافق وتطابق المحتوى، بلا وعد.
 */
import type { LocalizedText } from "@masar/domain";
import { PRICES_2027 } from "./price-import-data";

export interface LaunchProduct {
  readonly slug: string;
  readonly kind: "membership" | "digital_program";
  readonly unit: "months" | "days";
  readonly count: number;
  readonly priceMinor: number;
  /** ما كتبه الاستيراد (موضع السطر في قائمته): قيمة أخرى تعني أن المالك غيّر الترتيب. */
  readonly importedSortOrder: number;
  readonly summary: LocalizedText;
  /** ما يُنسخ من مزايا باقة 3 أشهر: بأسمائها العربية وحدها. للبرنامج الرقمي لا مزايا. */
  readonly benefits: readonly string[];
}

export interface PlansLaunchData {
  /** مفتاح الإطلاق في سجل التدقيق: كل خطوة تُنفَّذ به مرة واحدة. */
  readonly key: string;
  readonly products: readonly LaunchProduct[];
  /** باقة 3 أشهر: مصدر المزايا بأسمائها كما يعرضها الموقع. */
  readonly benefitsFrom: number;
  /** الباقات القائمة بعد المسودات في الترتيب، بمددها بالأشهر من الأقصر. */
  readonly existingMonths: readonly number[];
  readonly hide: {
    readonly slug: string;
    readonly accessDays: number;
    readonly priceMinor: number;
  };
  readonly rename: {
    readonly slug: string;
    readonly accessDays: number;
    /** الاسم الذي كان معروضًا على الموقع الحي؛ أي اسم آخر كتبه المالك فلا يُمس. */
    readonly from: string;
    readonly to: string;
  };
  readonly clubName: { readonly from: string; readonly to: string };
  readonly ignoredDigitalSlugs: readonly string[];
}

/** مرافق يدخلها حامل تذكرة اليوم. الحصص والتمارين الوظيفية (تُقدَّم حصصًا) لا يثبت نص شمولها للتذكرة. */
const FACILITIES = ["صالة الحديد", "المسبح", "الجاكوزي", "الساونا", "البخار"];
const MEMBERSHIP_BENEFITS = [...FACILITIES, "التمارين الوظيفية", "الحصص الجماعية"];

const CLUB_TEXTS: Readonly<
  Record<string, { readonly summary: LocalizedText; readonly benefits: readonly string[] }>
> = {
  "day-pass": {
    summary: {
      ar: "دخول ليوم واحد يشمل صالة الحديد والمسبح والجاكوزي والساونا والبخار.",
      en: "One day of access to the strength floor, pool, jacuzzi, sauna and steam room.",
    },
    benefits: FACILITIES,
  },
  "week-pass": {
    summary: {
      ar: "دخول لأسبوع واحد يشمل صالة الحديد والمسبح والجاكوزي والساونا والبخار.",
      en: "One week of access to the strength floor, pool, jacuzzi, sauna and steam room.",
    },
    benefits: FACILITIES,
  },
  "one-month": {
    summary: {
      ar: "كل مرافق النادي لمدة شهر واحد.",
      en: "Every club facility for one month.",
    },
    benefits: MEMBERSHIP_BENEFITS,
  },
};

const FEW_DAYS_MAX = 10;
const daysAr = (days: number): string =>
  `${String(days)} ${days <= FEW_DAYS_MAX ? "أيام" : "يومًا"}`;

function programSummary(days: number): LocalizedText {
  return {
    ar: `برنامج يلا ستارت كاملًا لمدة ${daysAr(days)}، بالمحتوى نفسه في كل المدد.`,
    en: `The full Yalla Start program for ${String(days)} days, with the same content as every other duration.`,
  };
}

const RENAMED_DAYS = 30;
const HIDDEN_DAYS = 42;
const HIDDEN_PRICE = 49_900;
const QUARTER_MONTHS = 3;

const clubProducts = PRICES_2027.club.flatMap((line, index): LaunchProduct[] => {
  const texts = CLUB_TEXTS[line.slug];
  return texts === undefined
    ? []
    : [{ ...line, ...texts, kind: "membership", importedSortOrder: index }];
});

const digitalProducts = PRICES_2027.digital.flatMap((line, index): LaunchProduct[] =>
  line.accessDays === RENAMED_DAYS
    ? []
    : [
        {
          slug: line.slug,
          kind: "digital_program",
          unit: "days",
          count: line.accessDays,
          priceMinor: line.priceMinor,
          importedSortOrder: PRICES_2027.club.length + index,
          summary: programSummary(line.accessDays),
          benefits: [],
        },
      ],
);

export const PLANS_LAUNCH_2027: PlansLaunchData = {
  key: "plans-launch-2027",
  products: [...clubProducts, ...digitalProducts],
  benefitsFrom: QUARTER_MONTHS,
  existingMonths: PRICES_2027.club
    .filter((line) => line.unit === "months" && CLUB_TEXTS[line.slug] === undefined)
    .map((line) => line.count),
  hide: { slug: "yalla-start-499", accessDays: HIDDEN_DAYS, priceMinor: HIDDEN_PRICE },
  rename: {
    slug: "yalla-start-299",
    accessDays: RENAMED_DAYS,
    from: "الباقة الأساسية — يلا ستارت",
    to: "شهر واحد",
  },
  clubName: { from: "12 شهرا", to: "12 شهرًا" },
  ignoredDigitalSlugs: PRICES_2027.ignoredDigitalSlugs,
};
