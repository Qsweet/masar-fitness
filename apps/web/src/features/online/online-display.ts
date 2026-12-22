import {
  computeAdaptiveNutrition,
  GENDER_SPECS,
  type AgeBracket,
  type AthleteRank,
  type DailyActivity,
  type FemaleStage,
  type OnlineGender,
  type OnlineGoalId,
} from "@masar/domain";

const DEFAULT_DAYS_PER_WEEK = 4;

export interface MemberNutritionInput {
  readonly gender?: OnlineGender | undefined;
  readonly femaleStage?: FemaleStage | undefined;
  readonly ageBracket?: AgeBracket | undefined;
  readonly dailyActivity?: DailyActivity | undefined;
  readonly goalId?: OnlineGoalId | undefined;
  readonly initialWeightKg?: number | undefined;
  readonly daysPerWeek?: number | undefined;
  readonly surveyGoal?: string | string[] | undefined;
  readonly latestWeightKg?: number | undefined;
  readonly programWaterCups?: number | undefined;
  readonly programProteinGrams?: number | undefined;
}

function resolveBaseProfile(input: MemberNutritionInput) {
  const gender: OnlineGender = input.gender ?? "male";
  const fallbackGoal: OnlineGoalId = input.surveyGoal === "بناء العضل" ? "muscle" : "fat_loss";
  const weightKg =
    input.latestWeightKg ?? input.initialWeightKg ?? GENDER_SPECS[gender].defaultWeightKg;
  return {
    gender,
    weightKg,
    femaleStage: input.femaleStage ?? "standard",
    ageBracket: input.ageBracket ?? "18_30",
    dailyActivity: input.dailyActivity ?? "moderate",
    goalId: input.goalId ?? fallbackGoal,
    daysPerWeek: input.daysPerWeek ?? DEFAULT_DAYS_PER_WEEK,
  };
}

/** يحسب السعرات والبروتين والماء المعايرة لملف المشترك/ة من مصدر واحد موحّد. */
export function resolveAdaptiveMemberGoals(input: MemberNutritionInput) {
  const profile = resolveBaseProfile(input);
  const base = computeAdaptiveNutrition(profile);
  return {
    goalId: profile.goalId,
    gender: profile.gender,
    weightKg: profile.weightKg,
    calories: base.calories,
    waterLiters: base.waterLiters,
    waterCups: input.programWaterCups ?? base.waterCups,
    proteinGrams: input.programProteinGrams ?? base.proteinGrams,
  };
}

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

/** يحسب يوم الرحلة الحالي والمتبقي ونسبة التقدّم بمعادلة واحدة موحّدة في كل الشاشات. */
export function computeJourneyProgress(
  grantedAt: Date | null,
  expiresAt: Date | null,
  accessDays: number,
) {
  const now = Date.now();
  const total = Math.max(1, accessDays);
  const elapsed = grantedAt
    ? Math.max(1, Math.floor((now - grantedAt.getTime()) / MS_PER_DAY) + 1)
    : 1;
  const currentDay = Math.min(total, elapsed);
  const remaining = expiresAt
    ? Math.max(0, Math.ceil((expiresAt.getTime() - now) / MS_PER_DAY))
    : Math.max(0, total - currentDay);
  const pct = Math.min(FULL_PCT, Math.max(MIN_PCT, Math.round((currentDay / total) * FULL_PCT)));
  return { currentDay, total, remaining, pct };
}
