export type FitnessGoal = "weight_loss" | "muscle_gain" | "rehab" | "fitness";

export type FitnessLevel = "excellent" | "good" | "moderate" | "starter";

export interface FitnessAssessmentInput {
  readonly age: number;
  readonly weightKg: number;
  readonly heightCm: number;
  readonly goal: FitnessGoal;
}

export interface FitnessAssessmentResult {
  readonly bmi: number;
  readonly fitnessIndex: number;
  readonly level: FitnessLevel;
  readonly goal: FitnessGoal;
}

const MIN_AGE = 14;
const MAX_AGE = 90;
const MIN_WEIGHT_KG = 30;
const MAX_WEIGHT_KG = 250;
const MIN_HEIGHT_CM = 120;
const MAX_HEIGHT_CM = 230;
const CM_PER_METER = 100;
const DECIMAL_SCALE = 10;

const IDEAL_BMI = 22.5;
const BMI_PENALTY_FACTOR = 2.4;
const BASE_SCORE = 88;
const AGE_REFERENCE = 25;
const AGE_PENALTY_FACTOR = 0.25;
const MIN_INDEX = 45;
const MAX_INDEX = 96;

const EXCELLENT_THRESHOLD = 82;
const GOOD_THRESHOLD = 70;
const MODERATE_THRESHOLD = 58;
const GOAL_FITNESS_ADJUSTMENT = 2;
const GOAL_MUSCLE_ADJUSTMENT = 0;
const GOAL_WEIGHT_LOSS_ADJUSTMENT = -2;
const GOAL_REHAB_ADJUSTMENT = -4;

function clampNumber(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return min;
  }
  return Math.min(max, Math.max(min, value));
}

function classifyLevel(index: number): FitnessLevel {
  if (index >= EXCELLENT_THRESHOLD) {
    return "excellent";
  }
  if (index >= GOOD_THRESHOLD) {
    return "good";
  }
  if (index >= MODERATE_THRESHOLD) {
    return "moderate";
  }
  return "starter";
}

function goalAdjustment(goal: FitnessGoal): number {
  switch (goal) {
    case "fitness":
      return GOAL_FITNESS_ADJUSTMENT;
    case "muscle_gain":
      return GOAL_MUSCLE_ADJUSTMENT;
    case "weight_loss":
      return GOAL_WEIGHT_LOSS_ADJUSTMENT;
    case "rehab":
      return GOAL_REHAB_ADJUSTMENT;
  }
}

/**
 * يحسب مؤشر كتلة الجسم ومؤشر اللياقة الإرشادي الفوري دون تخزين أي بيانات صحية.
 * يستخدم فقط لتوجيه الزائر إلى المسار المناسب داخل النادي.
 */
export function computeFitnessAssessment(input: FitnessAssessmentInput): FitnessAssessmentResult {
  const age = clampNumber(Math.round(input.age), MIN_AGE, MAX_AGE);
  const weightKg = clampNumber(input.weightKg, MIN_WEIGHT_KG, MAX_WEIGHT_KG);
  const heightCm = clampNumber(input.heightCm, MIN_HEIGHT_CM, MAX_HEIGHT_CM);

  const heightMeters = heightCm / CM_PER_METER;
  const rawBmi = weightKg / (heightMeters * heightMeters);
  const bmi = Math.round(rawBmi * DECIMAL_SCALE) / DECIMAL_SCALE;

  const bmiPenalty = Math.abs(bmi - IDEAL_BMI) * BMI_PENALTY_FACTOR;
  const agePenalty = Math.max(0, age - AGE_REFERENCE) * AGE_PENALTY_FACTOR;
  const rawIndex = BASE_SCORE - bmiPenalty - agePenalty + goalAdjustment(input.goal);
  const fitnessIndex = Math.round(clampNumber(rawIndex, MIN_INDEX, MAX_INDEX));

  return {
    bmi,
    fitnessIndex,
    level: classifyLevel(fitnessIndex),
    goal: input.goal,
  };
}
