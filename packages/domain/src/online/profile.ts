export type OnlineGender = "male" | "female";
export type FemaleStage = "standard" | "pregnant" | "postpartum_nursing";
export type AgeBracket = "18_30" | "31_45" | "46_plus";
export type DailyActivity = "desk" | "moderate" | "active";
export type OnlineGoalId = "fat_loss" | "muscle" | "strength" | "recovery";

export const ONLINE_GENDERS: readonly OnlineGender[] = ["male", "female"];
export const FEMALE_STAGES: readonly FemaleStage[] = ["standard", "pregnant", "postpartum_nursing"];
export const ONLINE_GOAL_IDS: readonly OnlineGoalId[] = [
  "fat_loss",
  "muscle",
  "strength",
  "recovery",
];
export const AGE_BRACKETS: readonly AgeBracket[] = ["18_30", "31_45", "46_plus"];
export const DAILY_ACTIVITIES: readonly DailyActivity[] = ["desk", "moderate", "active"];

export interface GenderSpec {
  readonly defaultWeightKg: number;
  readonly minKcalFloor: number;
  readonly maxProteinCap: number;
  readonly waterMlPerKg: number;
  readonly minWaterMl: number;
  readonly kcalDayBonus: number;
}

export const GENDER_SPECS: Readonly<Record<OnlineGender, GenderSpec>> = {
  male: {
    defaultWeightKg: 82,
    minKcalFloor: 1500,
    maxProteinCap: 210,
    waterMlPerKg: 35,
    minWaterMl: 2500,
    kcalDayBonus: 60,
  },
  female: {
    defaultWeightKg: 64,
    minKcalFloor: 1250,
    maxProteinCap: 140,
    waterMlPerKg: 32,
    minWaterMl: 2000,
    kcalDayBonus: 45,
  },
};

export interface AdaptiveProfileInput {
  readonly gender: OnlineGender;
  readonly femaleStage: FemaleStage;
  readonly ageBracket: AgeBracket;
  readonly dailyActivity: DailyActivity;
  readonly goalId: OnlineGoalId;
  readonly weightKg: number;
  readonly daysPerWeek: number;
}

export interface ClinicalFlags {
  readonly prenatalMode: boolean;
  readonly postpartumMode: boolean;
  readonly disableFatLossDeficit: boolean;
  readonly lowImpactPreferred: boolean;
  readonly deskMobilityBlock: boolean;
  readonly jointPrepWarmup: boolean;
}

export interface AdaptiveNutrition {
  readonly calories: number;
  readonly proteinGrams: number;
  readonly waterLiters: string;
  readonly waterCups: number;
  readonly expectedDeltaKg: number;
  readonly clinical: ClinicalFlags;
}

interface GoalMacroSpec {
  readonly maleKcalPerKg: number;
  readonly femaleKcalPerKg: number;
  readonly maleProteinPerKg: number;
  readonly femaleProteinPerKg: number;
}

const GOAL_MACRO_SPECS: Readonly<Record<OnlineGoalId, GoalMacroSpec>> = {
  fat_loss: {
    maleKcalPerKg: 23,
    femaleKcalPerKg: 21,
    maleProteinPerKg: 1.9,
    femaleProteinPerKg: 1.7,
  },
  muscle: {
    maleKcalPerKg: 31,
    femaleKcalPerKg: 26,
    maleProteinPerKg: 2.05,
    femaleProteinPerKg: 1.8,
  },
  strength: {
    maleKcalPerKg: 27,
    femaleKcalPerKg: 24,
    maleProteinPerKg: 1.8,
    femaleProteinPerKg: 1.6,
  },
  recovery: {
    maleKcalPerKg: 26,
    femaleKcalPerKg: 23,
    maleProteinPerKg: 1.6,
    femaleProteinPerKg: 1.45,
  },
};

const AGE_KCAL_MULT: Readonly<Record<AgeBracket, number>> = {
  "18_30": 1,
  "31_45": 0.96,
  "46_plus": 0.91,
};

const NEAT_KCAL_MULT: Readonly<Record<DailyActivity, number>> = {
  desk: 0.95,
  moderate: 1,
  active: 1.12,
};

const DEFAULT_DAYS = 4;
const ROUND_STEP = 10;
export const ML_PER_LITER = 1000;
export const ML_PER_CUP = 250;
const MIN_CUPS = 8;
const SENIOR_PROTEIN_FLOOR = 1.6;
const PRENATAL_MAINT_KCAL_PER_KG = 24;
const PRENATAL_KCAL_BONUS = 300;
const PRENATAL_MIN_KCAL = 1700;
const PRENATAL_WATER_BONUS_ML = 350;
const PRENATAL_MIN_WATER_ML = 2400;
const POSTPARTUM_KCAL_BONUS = 400;
const POSTPARTUM_MIN_KCAL = 1800;
const POSTPARTUM_WATER_BONUS_ML = 700;
const POSTPARTUM_MIN_WATER_ML = 2800;
const ACTIVE_WATER_BONUS_ML = 350;
const MALE_FAT_LOSS_BASE_PCT = 0.038;
const FEMALE_FAT_LOSS_BASE_PCT = 0.03;
const DAY_DELTA_STEP = 0.005;
const POSTPARTUM_MAX_DROP_KG = 2;
const MALE_MUSCLE_GAIN_BASE_KG = 0.85;
const FEMALE_MUSCLE_GAIN_BASE_KG = 0.45;
const MUSCLE_DAY_STEP_KG = 0.1;

export function parseOnlineGender(raw: string | null | undefined): OnlineGender {
  return raw === "female" || raw === "أنثى" ? "female" : "male";
}

export function parseFemaleStage(raw: string | null | undefined): FemaleStage {
  if (raw === "pregnant" || raw === "حامل") return "pregnant";
  if (raw === "postpartum_nursing" || raw === "بعد الولادة / مرضعة") return "postpartum_nursing";
  return "standard";
}

// القيم الثلاث التالية مدخلات حساب: الغائب والمجهول `undefined`، ولا قيمة افتراضية (القرار 145).

export function parseAgeBracket(raw: string | null | undefined): AgeBracket | undefined {
  if (raw === "18_30" || raw === "18-30") return "18_30";
  if (raw === "31_45" || raw === "31-45") return "31_45";
  if (raw === "46_plus" || raw === "46+") return "46_plus";
  return undefined;
}

export function parseDailyActivity(raw: string | null | undefined): DailyActivity | undefined {
  if (raw === "desk" || raw === "عمل مكتبي") return "desk";
  if (raw === "moderate" || raw === "حركة متوسطة") return "moderate";
  if (raw === "active" || raw === "عمل نشط") return "active";
  return undefined;
}

export function parseOnlineGoalId(raw: string | null | undefined): OnlineGoalId | undefined {
  return ONLINE_GOAL_IDS.find((goalId) => goalId === raw);
}

export function resolveClinicalFlags(
  gender: OnlineGender,
  femaleStage: FemaleStage,
  ageBracket: AgeBracket,
  dailyActivity: DailyActivity,
): ClinicalFlags {
  const effectiveStage: FemaleStage = gender === "female" ? femaleStage : "standard";
  const prenatalMode = effectiveStage === "pregnant";
  const postpartumMode = effectiveStage === "postpartum_nursing";
  return {
    prenatalMode,
    postpartumMode,
    disableFatLossDeficit: prenatalMode,
    lowImpactPreferred: prenatalMode || postpartumMode || ageBracket === "46_plus",
    deskMobilityBlock: dailyActivity === "desk",
    jointPrepWarmup: ageBracket === "46_plus" || ageBracket === "31_45",
  };
}

function computeDeltaKg(input: AdaptiveProfileInput, clinical: ClinicalFlags): number {
  const dayOffset = input.daysPerWeek - DEFAULT_DAYS;
  if (clinical.prenatalMode) return 0;
  if (input.goalId === "fat_loss") {
    const basePct = input.gender === "female" ? FEMALE_FAT_LOSS_BASE_PCT : MALE_FAT_LOSS_BASE_PCT;
    const rawDrop = input.weightKg * (basePct + dayOffset * DAY_DELTA_STEP);
    const capped = clinical.postpartumMode ? Math.min(rawDrop, POSTPARTUM_MAX_DROP_KG) : rawDrop;
    return Number(Math.max(0, capped).toFixed(1));
  }
  if (input.goalId === "muscle") {
    const baseGain =
      input.gender === "female" ? FEMALE_MUSCLE_GAIN_BASE_KG : MALE_MUSCLE_GAIN_BASE_KG;
    return Number(Math.max(0, baseGain + dayOffset * MUSCLE_DAY_STEP_KG).toFixed(1));
  }
  return 0;
}

function computeCalories(input: AdaptiveProfileInput, clinical: ClinicalFlags): number {
  const gSpec = GENDER_SPECS[input.gender];
  const mSpec = GOAL_MACRO_SPECS[input.goalId];
  const baseKcalPerKg = clinical.prenatalMode
    ? PRENATAL_MAINT_KCAL_PER_KG
    : input.gender === "female"
      ? mSpec.femaleKcalPerKg
      : mSpec.maleKcalPerKg;

  const stageKcalBonus = clinical.prenatalMode
    ? PRENATAL_KCAL_BONUS
    : clinical.postpartumMode
      ? POSTPARTUM_KCAL_BONUS
      : 0;
  const minKcalFloor = clinical.postpartumMode
    ? POSTPARTUM_MIN_KCAL
    : clinical.prenatalMode
      ? PRENATAL_MIN_KCAL
      : gSpec.minKcalFloor;

  const rawKcal =
    input.weightKg *
      baseKcalPerKg *
      AGE_KCAL_MULT[input.ageBracket] *
      NEAT_KCAL_MULT[input.dailyActivity] +
    (input.daysPerWeek - DEFAULT_DAYS) * gSpec.kcalDayBonus +
    stageKcalBonus;
  return Math.max(minKcalFloor, Math.round(rawKcal / ROUND_STEP) * ROUND_STEP);
}

function computeProteinGrams(input: AdaptiveProfileInput): number {
  const mSpec = GOAL_MACRO_SPECS[input.goalId];
  const basePro = input.gender === "female" ? mSpec.femaleProteinPerKg : mSpec.maleProteinPerKg;
  const effectivePro =
    input.ageBracket === "46_plus" ? Math.max(basePro, SENIOR_PROTEIN_FLOOR) : basePro;
  return Math.min(
    GENDER_SPECS[input.gender].maxProteinCap,
    Math.round(input.weightKg * effectivePro),
  );
}

function computeWaterMl(input: AdaptiveProfileInput, clinical: ClinicalFlags): number {
  const gSpec = GENDER_SPECS[input.gender];
  const stageWaterBonus = clinical.postpartumMode
    ? POSTPARTUM_WATER_BONUS_ML
    : clinical.prenatalMode
      ? PRENATAL_WATER_BONUS_ML
      : 0;
  const neatWaterBonus = input.dailyActivity === "active" ? ACTIVE_WATER_BONUS_ML : 0;
  const minWaterMl = clinical.postpartumMode
    ? POSTPARTUM_MIN_WATER_ML
    : clinical.prenatalMode
      ? PRENATAL_MIN_WATER_ML
      : gSpec.minWaterMl;
  return Math.max(
    minWaterMl,
    input.weightKg * gSpec.waterMlPerKg + stageWaterBonus + neatWaterBonus,
  );
}

/**
 * المعادلة الحسابية لـ«يلا ستارت». لا تستدعِها لمشترك مباشرة: `resolveNutritionTargets` يتحقق من مدخلاتها.
 *
 * ما تنفذه فعلًا:
 * - السعرات = الوزن × معامل ثابت للهدف والجنس × معامل العمر × معامل الحركة + بدل لكل يوم تدريب فوق أربعة
 *   أو دونها، ولا تنزل عن حد أدنى للجنس.
 * - البروتين = الوزن × جم/كجم بحسب الهدف والجنس، بسقف للجنس.
 * - الماء = الوزن × مل/كجم بحسب الجنس، بحد أدنى.
 *
 * ليست معادلة أيض أساسي معروفة (لا Mifflin ولا Harris-Benedict): لا يدخلها الطول ولا العمر بالسنوات.
 * لا مرجع مسجَّل لمعاملاتها، وكان هنا إسناد إلى ACOG وACSM وISSN بلا دليل فحُذف.
 * تعديل المعاملات أو اعتمادها قرار المالك ومختص تغذية (القرار 145).
 */
export function computeAdaptiveNutrition(input: AdaptiveProfileInput): AdaptiveNutrition {
  const clinical = resolveClinicalFlags(
    input.gender,
    input.femaleStage,
    input.ageBracket,
    input.dailyActivity,
  );
  const waterMl = computeWaterMl(input, clinical);
  return {
    calories: computeCalories(input, clinical),
    proteinGrams: computeProteinGrams(input),
    waterLiters: (waterMl / ML_PER_LITER).toFixed(1),
    waterCups: Math.max(MIN_CUPS, Math.round(waterMl / ML_PER_CUP)),
    expectedDeltaKg: computeDeltaKg(input, clinical),
    clinical,
  };
}

/** سطر «صدى التخصيص الحي» ليشعر الزائر والزائرة أن الخطة صُمّمت لواقع حياتهما. */
export function buildPersonalizationEcho(
  gender: OnlineGender,
  femaleStage: FemaleStage,
  ageBracket: AgeBracket,
  dailyActivity: DailyActivity,
): string {
  const clinical = resolveClinicalFlags(gender, femaleStage, ageBracket, dailyActivity);
  if (clinical.prenatalMode) {
    return "وضع الحمل الآمن: تمارين منخفضة الشدة لثبات الحوض وتخفيف آلام الظهر + تغذية متوازنة بلا عجز حاد (مع مراعاة متابعة طبيبتكِ).";
  }
  if (clinical.postpartumMode) {
    return "وضع ما بعد الولادة والرضاعة الآمن: دعم غذائي إضافي (+400 سعرة) وترطيب أعلى + شدّ تدريجي آمن لقاع الحوض والجذع.";
  }
  if (ageBracket === "46_plus") {
    return gender === "female"
      ? "مخصّص لفئة +46: إحماء مفاصل ممتد، تمارين لطيفة على الركبتين، وأرضية بروتين تحمي الكتلة العضلية والعظام."
      : "مخصّص لفئة +46: إحماء مفاصل ممتد، تمارين صديقة للركبتين والظهر، وأرضية بروتين تحافظ على الكتلة العضلية والقوة.";
  }
  if (dailyActivity === "desk") {
    return gender === "female"
      ? "مخصّص لعملكِ المكتبي: إضافة بلوك يومي لفك تيبّس الرقبة والورك وأسفل الظهر مع ضبط السعرات لقلة الحركة."
      : "مخصّص لعملك المكتبي: إضافة بلوك يومي لفك تيبّس الرقبة والورك وأسفل الظهر مع ضبط السعرات لقلة الحركة.";
  }
  if (dailyActivity === "active") {
    return gender === "female"
      ? "مخصّص ليومكِ النشط: رفع السعرات والترطيب لتعويض المجهود اليومي مع موازنة إجهاد الساقين."
      : "مخصّص لعملك الميداني النشط: رفع السعرات والترطيب لتعويض المجهود اليومي مع خفض إجهاد الساقين.";
  }
  return gender === "female"
    ? "خطة أنثوية متوازنة معايرة لوزنكِ وعمركِ لنتائج ملموسة في القوام والطاقة بدون حرمان."
    : "خطة متوازنة معايرة لوزنك وعمرك لنتائج ملموسة في القوة والتكوين الجسدي بدون حرمان.";
}
