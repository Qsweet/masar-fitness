import type { LabGoalId } from "./yalla-start-lab-data";

export interface SimGoal {
  readonly id: LabGoalId;
  readonly label: string;
  readonly kcalPerKg: number;
  readonly proteinPerKg: number;
  readonly sessionMinutes: number;
  readonly mealSample: string;
  readonly focusSummary: string;
  readonly primaryDot: { readonly top: string; readonly left: string };
  readonly secondaryDot: { readonly top: string; readonly left: string };
}

export const SIM_GOAL_MAP: Readonly<Record<LabGoalId, SimGoal>> = {
  fat_loss: {
    id: "fat_loss",
    label: "حرق الدهون",
    kcalPerKg: 23,
    proteinPerKg: 1.9,
    sessionMinutes: 22,
    mealSample: "صدر دجاج مشوي مع رز بسمتي وسلطة (48 جم بروتين · 15 دقيقة)",
    focusSummary: "تركيز: الجذع والأرجل لرفع الحرق",
    primaryDot: { top: "41%", left: "50%" },
    secondaryDot: { top: "58%", left: "44%" },
  },
  muscle: {
    id: "muscle",
    label: "بناء العضل",
    kcalPerKg: 31,
    proteinPerKg: 2.1,
    sessionMinutes: 30,
    mealSample: "لحم مشوي أو سلمون مع بطاطس وخضار (54 جم بروتين · 20 دقيقة)",
    focusSummary: "تركيز: الصدر والكتف والفخذ",
    primaryDot: { top: "28%", left: "50%" },
    secondaryDot: { top: "38%", left: "34%" },
  },
  strength: {
    id: "strength",
    label: "القوة واللياقة",
    kcalPerKg: 27,
    proteinPerKg: 1.8,
    sessionMinutes: 26,
    mealSample: "شوفان بالتمر واللبن وبيض مسلوق (38 جم بروتين · 10 دقائق)",
    focusSummary: "تركيز: كامل الجسم والتوازن",
    primaryDot: { top: "58%", left: "44%" },
    secondaryDot: { top: "28%", left: "50%" },
  },
  recovery: {
    id: "recovery",
    label: "الاستشفاء والمرونة",
    kcalPerKg: 26,
    proteinPerKg: 1.6,
    sessionMinutes: 18,
    mealSample: "شوربة عدس مع دجاج وتمر ولبن (36 جم بروتين · 15 دقيقة)",
    focusSummary: "تركيز: المفاصل وأسفل الظهر",
    primaryDot: { top: "41%", left: "50%" },
    secondaryDot: { top: "79%", left: "56%" },
  },
};

export const SIM_GOAL_IDS: readonly LabGoalId[] = ["fat_loss", "muscle", "strength", "recovery"];
export const DEFAULT_WEIGHT_KG = 82;
export const MIN_WEIGHT_KG = 50;
export const MAX_WEIGHT_KG = 130;
const DAYS_THREE = 3;
const DAYS_FOUR = 4;
const DAYS_FIVE = 5;
export const DAY_CHOICES = [DAYS_THREE, DAYS_FOUR, DAYS_FIVE] as const;
export const DEFAULT_DAYS = DAYS_FOUR;

const WATER_ML_PER_KG = 35;
const ML_PER_LITER = 1000;
const KCAL_DAY_BONUS = 60;
const FAT_LOSS_FACTOR = 0.011;
const MUSCLE_GAIN_FACTOR = 0.004;
const ROUND_STEP = 10;
const HALF = 2;

export interface SimProjection {
  readonly calories: number;
  readonly proteinGrams: number;
  readonly waterLiters: string;
  readonly headline: string;
  readonly badge: string;
  readonly startLabel: string;
  readonly midLabel: string;
  readonly endLabel: string;
  readonly pathD: string;
  readonly areaD: string;
}

export function computeSimProjection(goal: SimGoal, weightKg: number, days: number): SimProjection {
  const calories =
    Math.round((weightKg * goal.kcalPerKg + (days - DEFAULT_DAYS) * KCAL_DAY_BONUS) / ROUND_STEP) *
    ROUND_STEP;
  const proteinGrams = Math.round(weightKg * goal.proteinPerKg);
  const waterLiters = ((weightKg * WATER_ML_PER_KG) / ML_PER_LITER).toFixed(1);

  if (goal.id === "fat_loss") {
    const drop = Number((weightKg * FAT_LOSS_FACTOR * days).toFixed(1));
    const mid = Number((weightKg - drop / HALF).toFixed(1));
    const end = Number((weightKg - drop).toFixed(1));
    return {
      calories,
      proteinGrams,
      waterLiters,
      headline: `من ${String(weightKg)} كجم إلى ${String(end)} كجم خلال 42 يومًا`,
      badge: `-${String(drop)} كجم دهون متوقعة`,
      startLabel: `اليوم 1: ${String(weightKg)} كجم`,
      midLabel: `الأسبوع 3: ${String(mid)} كجم`,
      endLabel: `اليوم 42: ${String(end)} كجم`,
      pathD: "M 14 22 C 110 28, 210 52, 346 72",
      areaD: "M 14 22 C 110 28, 210 52, 346 72 L 346 86 L 14 86 Z",
    };
  }
  const gain = Number((weightKg * MUSCLE_GAIN_FACTOR * days).toFixed(1));
  const end = Number((weightKg + gain).toFixed(1));
  const headline =
    goal.id === "muscle"
      ? `بناء +${String(gain)} كجم كتلة عضلية صافية خلال 42 يومًا`
      : goal.id === "strength"
        ? "رفع القوة والأداء بنسبة +24% خلال 42 يومًا"
        : "تحسّن المرونة وجودة النوم والتعافي خلال 42 يومًا";
  const badge =
    goal.id === "muscle" ? `الوزن المستهدف: ${String(end)} كجم` : `${String(days)} جلسات/أسبوع`;
  return {
    calories,
    proteinGrams,
    waterLiters,
    headline,
    badge,
    startLabel: "اليوم 1: نقطة الانطلاق",
    midLabel: "الأسبوع 3: تكيّف وثبات",
    endLabel: "اليوم 42: ذروة الأداء",
    pathD: "M 14 72 C 115 62, 220 34, 346 18",
    areaD: "M 14 72 C 115 62, 220 34, 346 18 L 346 86 L 14 86 Z",
  };
}
