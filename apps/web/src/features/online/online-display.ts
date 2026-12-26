import type {
  AgeBracket,
  AthleteRank,
  DailyActivity,
  FemaleStage,
  OnlineGender,
} from "@masar/domain";

const MS_PER_DAY = 86_400_000;
const FULL_PCT = 100;
const MIN_PCT = 4;

export const AGE_OPTIONS: readonly { readonly id: AgeBracket; readonly label: string }[] = [
  { id: "18_30", label: "18–30 سنة" },
  { id: "31_45", label: "31–45 سنة" },
  { id: "46_plus", label: "+46 سنة" },
];

export const ACTIVITY_OPTIONS: readonly { readonly id: DailyActivity; readonly label: string }[] = [
  { id: "desk", label: "عمل مكتبي" },
  { id: "moderate", label: "حركة متوسطة" },
  { id: "active", label: "عمل نشط" },
];

export const FEMALE_STAGE_OPTIONS: readonly { readonly id: FemaleStage; readonly label: string }[] =
  [
    { id: "standard", label: "غير حامل" },
    { id: "pregnant", label: "حامل (وضع آمن)" },
    { id: "postpartum_nursing", label: "بعد الولادة / مرضعة" },
  ];

export const AGE_LABELS: Readonly<Record<AgeBracket, string>> = {
  "18_30": "18–30 سنة",
  "31_45": "31–45 سنة",
  "46_plus": "+46 سنة",
};

export const ACTIVITY_LABELS: Readonly<Record<DailyActivity, string>> = {
  desk: "عمل مكتبي",
  moderate: "حركة متوسطة",
  active: "عمل نشط",
};

export const FEMALE_STAGE_LABELS: Readonly<Record<FemaleStage, string>> = {
  standard: "",
  pregnant: "وضع الحمل الآمن",
  postpartum_nursing: "بعد الولادة / مرضعة",
};

const MALE_RANKS: Readonly<Record<AthleteRank, string>> = {
  starter: "مبتدئ يلا ستارت",
  fighter: "مقاتل مثابر",
  champion: "بطل يلا ستارت",
  elite: "نخبة الأبطال",
};

const FEMALE_RANKS: Readonly<Record<AthleteRank, string>> = {
  starter: "مبتدئة يلا ستارت",
  fighter: "مقاتلة مثابرة",
  champion: "بطلة يلا ستارت",
  elite: "نخبة البطلات",
};

/** يوحّد اسم البرنامج الرقمي ويمنع تسرّب اسم «عزم» القديم من سجلات قاعدة البيانات. */
export function sanitizeProgramName(raw: string): string {
  return /عَ?زْ?م/u.test(raw) ? "يلا ستارت — Yalla Start" : raw;
}

/** يعيد لقب المشترك/ة المؤنّث أو المذكّر من مصدر واحد موحّد. */
export function getRankLabel(rank: AthleteRank, gender: OnlineGender = "male"): string {
  return (gender === "female" ? FEMALE_RANKS : MALE_RANKS)[rank];
}

export function longDate(date: Date): string {
  return new Intl.DateTimeFormat("ar-SA-u-ca-gregory", {
    dateStyle: "long",
    timeZone: "Asia/Riyadh",
  }).format(date);
}

interface JourneyFacts {
  readonly grantedAt: Date | null;
  readonly expiresAt: Date | null;
  readonly offer: { readonly accessDays: number };
  /** رصيد التجميد المغلق: أيام توقف فيها البرنامج وأُضيفت إلى نهايته، فلا تُحسب من أيام الرحلة. */
  readonly freeze: { readonly creditedMs: number | null } | null;
  /** نهاية المدة الجارية حين تليها مدد مدفوعة (القرار 180): يوم الرحلة من مدة البرنامج المعروض. */
  readonly periodEndsAt?: Date | null;
}

function usedPeriodMs({ grantedAt, offer, freeze, periodEndsAt }: JourneyFacts, now: number) {
  if (periodEndsAt) return offer.accessDays * MS_PER_DAY - (periodEndsAt.getTime() - now);
  return grantedAt ? now - grantedAt.getTime() - (freeze?.creditedMs ?? 0) : 0;
}

/** يحسب يوم الرحلة الحالي والمتبقي ونسبة التقدّم بمعادلة واحدة موحّدة في كل الشاشات. */
export function computeJourneyProgress(enrollment: JourneyFacts, at: Date = new Date()) {
  const { expiresAt, offer } = enrollment;
  const now = at.getTime();
  const total = Math.max(1, offer.accessDays);
  const usedMs = usedPeriodMs(enrollment, now);
  const currentDay = Math.min(total, Math.max(1, Math.floor(usedMs / MS_PER_DAY) + 1));
  const remaining = expiresAt
    ? Math.max(0, Math.ceil((expiresAt.getTime() - now) / MS_PER_DAY))
    : Math.max(0, total - currentDay);
  const pct = Math.min(FULL_PCT, Math.max(MIN_PCT, Math.round((currentDay / total) * FULL_PCT)));
  return { currentDay, total, remaining, pct };
}

/** إشعار «مجمّد» يبقى في الرابط بعد انتهاء التجميد: لا يُعرض إلا والتجميد قائم. */
export function visibleNotice(value: unknown, isFrozen: boolean): string | undefined {
  if (typeof value !== "string" || (value === "frozen" && !isFrozen)) return undefined;
  return value;
}
