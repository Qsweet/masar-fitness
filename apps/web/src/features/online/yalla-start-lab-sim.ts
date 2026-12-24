import {
  buildPersonalizationEcho,
  computeAdaptiveNutrition,
  GENDER_SPECS,
  type AgeBracket,
  type DailyActivity,
  type FemaleStage,
  type OnlineGender,
  type OnlineGoalId,
} from "@masar/domain";
import {
  FEMALE_FEELS,
  FEMALE_GOALS,
  MALE_FEELS,
  MALE_GOALS,
  PRENATAL_FEELS,
} from "./yalla-start-lab-presets";

export interface SimGoalView {
  readonly id: OnlineGoalId;
  readonly label: string;
  readonly sessionMinutes: number;
  readonly mealSample: string;
  readonly focusSummary: string;
  readonly primaryDot: { readonly top: string; readonly left: string };
  readonly secondaryDot: { readonly top: string; readonly left: string };
}

export interface SimCheckpoint {
  readonly index: number;
  readonly day: number;
  readonly shortLabel: string;
  readonly stageTitle: string;
  readonly metricText: string;
  readonly deltaText: string;
  readonly realFeel: string;
  readonly energyPct: number;
  readonly recoveryPct: number;
  readonly musclePct: number;
  readonly x: number;
  readonly y: number;
}

export interface SimProjection {
  readonly calories: number;
  readonly proteinGrams: number;
  readonly waterLiters: string;
  readonly headline: string;
  readonly badge: string;
  readonly echoMessage: string;
  readonly prenatalActive: boolean;
  readonly checkpoints: readonly SimCheckpoint[];
  readonly pathD: string;
  readonly areaD: string;
}

export interface SimInput {
  readonly gender: OnlineGender;
  readonly femaleStage: FemaleStage;
  readonly ageBracket: AgeBracket;
  readonly dailyActivity: DailyActivity;
  readonly goalId: OnlineGoalId;
  readonly weightKg: number;
  readonly days: number;
}

interface StageSpec {
  readonly index: number;
  readonly day: number;
  readonly shortLabel: string;
  readonly stageTitle: string;
  readonly ratio: number;
  readonly energyPct: number;
  readonly recoveryPct: number;
  readonly musclePct: number;
  readonly x: number;
  readonly downY: number;
  readonly upY: number;
  readonly strengthPct: number;
  readonly recoveryScore: number;
}

const STAGE_SPECS: readonly StageSpec[] = [
  {
    index: 0,
    day: 1,
    shortLabel: "اليوم 1",
    stageTitle: "نقطة الانطلاق وضبط المعايير",
    ratio: 0,
    energyPct: 58,
    recoveryPct: 62,
    musclePct: 44,
    x: 336,
    downY: 24,
    upY: 74,
    strengthPct: 0,
    recoveryScore: 62,
  },
  {
    index: 1,
    day: 14,
    shortLabel: "الأسبوع 2",
    stageTitle: "التكيّف وتصفية السوائل",
    ratio: 0.28,
    energyPct: 76,
    recoveryPct: 79,
    musclePct: 68,
    x: 236,
    downY: 38,
    upY: 58,
    strengthPct: 8,
    recoveryScore: 76,
  },
  {
    index: 2,
    day: 28,
    shortLabel: "الأسبوع 4",
    stageTitle: "ثبات الإيقاع والنتائج المرئية",
    ratio: 0.65,
    energyPct: 89,
    recoveryPct: 88,
    musclePct: 84,
    x: 132,
    downY: 58,
    upY: 38,
    strengthPct: 16,
    recoveryScore: 88,
  },
  {
    index: 3,
    day: 42,
    shortLabel: "اليوم 42",
    stageTitle: "ذروة التحوّل خلال 42 يومًا",
    ratio: 1,
    energyPct: 96,
    recoveryPct: 95,
    musclePct: 97,
    x: 28,
    downY: 74,
    upY: 22,
    strengthPct: 24,
    recoveryScore: 96,
  },
];

export const SIM_GOAL_IDS: readonly OnlineGoalId[] = ["fat_loss", "muscle", "strength", "recovery"];
const DAYS_THREE = 3;
const DAYS_FOUR = 4;
const DAYS_FIVE = 5;
export const DAY_CHOICES = [DAYS_THREE, DAYS_FOUR, DAYS_FIVE] as const;
export const DEFAULT_DAYS = DAYS_FOUR;
const BASE_STRENGTH_SCORE = 100;
const BASE_RECOVERY_SCORE = 62;

export function getGoalsForGender(
  gender: OnlineGender,
): Readonly<Record<OnlineGoalId, SimGoalView>> {
  return gender === "female" ? FEMALE_GOALS : MALE_GOALS;
}

export function getTwinImageForGender(gender: OnlineGender): string {
  return gender === "female" ? "/online/twin-female-front.jpg" : "/online/twin-front.jpg";
}

export function getGenderSpec(gender: OnlineGender) {
  return GENDER_SPECS[gender];
}

function formatMetric(
  input: SimInput,
  spec: StageSpec,
  deltaKg: number,
  prenatalMode: boolean,
): { readonly metricText: string; readonly deltaText: string } {
  if (prenatalMode || input.goalId === "recovery") {
    const diff = spec.recoveryScore - BASE_RECOVERY_SCORE;
    return {
      metricText: `${String(spec.recoveryScore)}% عافية`,
      deltaText: spec.index === 0 ? "حالة البداية" : `+${String(diff)}% راحة وتوازن`,
    };
  }
  if (input.goalId === "fat_loss") {
    const stepDrop = Number((deltaKg * spec.ratio).toFixed(1));
    const cur = Number((input.weightKg - stepDrop).toFixed(1));
    return {
      metricText: `${String(cur)} كجم`,
      deltaText: spec.index === 0 ? "وزن البداية" : `-${String(stepDrop)} كجم دهون`,
    };
  }
  if (input.goalId === "muscle") {
    const stepGain = Number((deltaKg * spec.ratio).toFixed(1));
    const cur = Number((input.weightKg + stepGain).toFixed(1));
    const unit = input.gender === "female" ? "شدّ عضلي" : "عضل";
    return {
      metricText: `${String(cur)} كجم`,
      deltaText: spec.index === 0 ? "وزن البداية" : `+${String(stepGain)} كجم ${unit}`,
    };
  }
  return {
    metricText: `${String(BASE_STRENGTH_SCORE + spec.strengthPct)} نقطة`,
    deltaText: spec.index === 0 ? "المستوى الأساسي" : `+${String(spec.strengthPct)}% أداء`,
  };
}

function resolveHeadline(
  input: SimInput,
  deltaKg: number,
  endMetric: string,
  prenatalMode: boolean,
): { readonly headline: string; readonly badge: string } {
  if (prenatalMode) {
    return {
      headline: "خطة حمل آمنة ومتوازنة خلال 42 يومًا — بلا عجز سعرات حاد",
      badge: "وضع الحمل الآمن (Prenatal)",
    };
  }
  if (input.goalId === "fat_loss") {
    return {
      headline: `من ${String(input.weightKg)} كجم إلى ${endMetric} خلال 42 يومًا`,
      badge: `-${String(deltaKg)} كجم دهون متوقعة`,
    };
  }
  if (input.goalId === "muscle") {
    return input.gender === "female"
      ? {
          headline: `نحت وشدّ القوام (+${String(deltaKg)} كجم عضل صافٍ) خلال 42 يومًا`,
          badge: "تناسق وشدّ بدون تضخيم",
        }
      : {
          headline: `بناء +${String(deltaKg)} كجم كتلة عضلية صافية خلال 42 يومًا`,
          badge: `الوزن المستهدف: ${endMetric}`,
        };
  }
  return {
    headline:
      input.goalId === "strength"
        ? "رفع القوة والتناسق بنسبة +24% خلال 42 يومًا"
        : "تحسّن المرونة وجودة النوم والتعافي خلال 42 يومًا",
    badge: `${String(input.days)} جلسات/أسبوع`,
  };
}

function buildCheckpoints(
  input: SimInput,
  expectedDeltaKg: number,
  prenatal: boolean,
  feels: readonly string[],
  downward: boolean,
): readonly SimCheckpoint[] {
  return STAGE_SPECS.map((spec) => {
    const { metricText, deltaText } = formatMetric(input, spec, expectedDeltaKg, prenatal);
    return {
      index: spec.index,
      day: spec.day,
      shortLabel: spec.shortLabel,
      stageTitle: spec.stageTitle,
      metricText,
      deltaText,
      realFeel: feels[spec.index] ?? "",
      energyPct: spec.energyPct,
      recoveryPct: spec.recoveryPct,
      musclePct: spec.musclePct,
      x: spec.x,
      y: downward ? spec.downY : spec.upY,
    };
  });
}

export function computeSimProjection(input: SimInput): SimProjection {
  const nutrition = computeAdaptiveNutrition({
    gender: input.gender,
    femaleStage: input.femaleStage,
    ageBracket: input.ageBracket,
    dailyActivity: input.dailyActivity,
    goalId: input.goalId,
    weightKg: input.weightKg,
    daysPerWeek: input.days,
  });
  const prenatal = nutrition.clinical.prenatalMode;
  const feels = prenatal
    ? PRENATAL_FEELS
    : (input.gender === "female" ? FEMALE_FEELS : MALE_FEELS)[input.goalId];
  const downward = !prenatal && input.goalId === "fat_loss";

  const checkpoints = buildCheckpoints(input, nutrition.expectedDeltaKg, prenatal, feels, downward);

  const endMetric = checkpoints[checkpoints.length - 1]?.metricText ?? "";
  const { headline, badge } = resolveHeadline(
    input,
    nutrition.expectedDeltaKg,
    endMetric,
    prenatal,
  );
  const pathD = downward
    ? "M 336 24 C 284 28, 258 34, 236 38 C 192 46, 166 52, 132 58 C 90 66, 58 71, 28 74"
    : "M 336 74 C 284 68, 258 62, 236 58 C 192 48, 166 43, 132 38 C 90 30, 58 25, 28 22";
  const areaD = `${pathD} L 28 92 L 336 92 Z`;

  return {
    calories: nutrition.calories,
    proteinGrams: nutrition.proteinGrams,
    waterLiters: nutrition.waterLiters,
    headline,
    badge,
    echoMessage: buildPersonalizationEcho(
      input.gender,
      input.femaleStage,
      input.ageBracket,
      input.dailyActivity,
    ),
    prenatalActive: prenatal,
    checkpoints,
    pathD,
    areaD,
  };
}
