import { isWithin, NUTRITION_TRAINING_DAYS, NUTRITION_WEIGHT_KG } from "./nutrition-bounds";
import type { NumericRange } from "./nutrition-bounds";
import {
  AGE_BRACKETS,
  computeAdaptiveNutrition,
  DAILY_ACTIVITIES,
  ML_PER_CUP,
  ML_PER_LITER,
  ONLINE_GENDERS,
  ONLINE_GOAL_IDS,
  type AdaptiveProfileInput,
  type AgeBracket,
  type DailyActivity,
  type OnlineGender,
  type OnlineGoalId,
} from "./profile";

/**
 * إجابات المشترك كما حفظها. الناقص `undefined` ولا يُستبدل بقيمة افتراضية.
 * لا مرحلة نسائية هنا: بوابة السلامة (القرار 142) تمنع الحامل والمرضع قبل الوصول إلى الحساب.
 */
export interface NutritionAnswers {
  readonly sex: OnlineGender | undefined;
  /** `unsupported`: أجاب المشترك بهدف لا معاملات له في المعادلة. */
  readonly goal: OnlineGoalId | "unsupported" | undefined;
  readonly ageBracket: AgeBracket | undefined;
  readonly dailyActivity: DailyActivity | undefined;
  readonly weightKg: number | undefined;
  readonly trainingDays: number | undefined;
}

export type NutritionInput = keyof NutritionAnswers;

/** ما يضبطه فريق البرنامج صراحة لمشتركي العرض. الغائب، أو ما خرج عن مدى المشترك نفسه، يعني نتيجة المعادلة. */
export interface NutritionOverride {
  readonly waterCups?: number | undefined;
  readonly proteinGrams?: number | undefined;
}

export type TargetSource = "formula" | "staff";

export interface NutritionTargets {
  readonly calories: number;
  readonly proteinGrams: number;
  readonly proteinSource: TargetSource;
  readonly waterCups: number;
  readonly waterLiters: string;
  readonly waterSource: TargetSource;
}

export type NutritionResult =
  | { readonly status: "ready"; readonly targets: NutritionTargets }
  | { readonly status: "incomplete"; readonly missing: readonly NutritionInput[] }
  | { readonly status: "out_of_range"; readonly input: "weightKg" | "trainingDays" }
  | { readonly status: "unsupported_goal" };

type CompleteAnswers = {
  readonly [Key in NutritionInput]-?: Exclude<NutritionAnswers[Key], undefined>;
};

const INPUT_ORDER: readonly NutritionInput[] = [
  "sex",
  "weightKg",
  "ageBracket",
  "dailyActivity",
  "goal",
  "trainingDays",
];

function missingInputs(answers: NutritionAnswers): NutritionInput[] {
  return INPUT_ORDER.filter((key) => answers[key] === undefined);
}

function isComplete(answers: NutritionAnswers): answers is CompleteAnswers {
  return missingInputs(answers).length === 0;
}

/** خارج المدى يسبق الناقص: لا نطلب من المشترك إكمال بيانات لن تعطيه رقمًا. */
function outOfRange(answers: NutritionAnswers): "weightKg" | "trainingDays" | undefined {
  const { sex, weightKg, trainingDays } = answers;
  if (sex && weightKg !== undefined && !isWithin(weightKg, NUTRITION_WEIGHT_KG[sex])) {
    return "weightKg";
  }
  if (trainingDays === undefined || isWithin(trainingDays, NUTRITION_TRAINING_DAYS)) {
    return undefined;
  }
  return "trainingDays";
}

/**
 * التجاوز واحد لكل المشتركين، فلا يُطبَّق إلا إن كان مما قد تعطيه المعادلة لجنس هذا المشترك ووزنه.
 * خارج ذلك يبقى له رقم المعادلة. لا نقصّه إلى الحد، لأنه سيرى رقمًا لم يضبطه أحد ولم تحسبه المعادلة.
 */
function applicableOverride(
  { gender, weightKg }: AdaptiveProfileInput,
  override: NutritionOverride,
): NutritionOverride {
  const limits = spanFor(gender, [weightKg]);
  const within = (value: number | undefined, range: NumericRange) =>
    value !== undefined && isWithin(value, range) ? value : undefined;
  return {
    proteinGrams: within(override.proteinGrams, limits.proteinGrams),
    waterCups: within(override.waterCups, limits.waterCups),
  };
}

function toTargets(input: AdaptiveProfileInput, requested: NutritionOverride): NutritionTargets {
  const formula = computeAdaptiveNutrition(input);
  const override = applicableOverride(input, requested);
  const waterCups = override.waterCups ?? formula.waterCups;
  return {
    calories: formula.calories,
    proteinGrams: override.proteinGrams ?? formula.proteinGrams,
    proteinSource: override.proteinGrams === undefined ? "formula" : "staff",
    waterCups,
    // من الأكواب المعروضة نفسها، فلا يناقض اللتر عدد الأكواب
    waterLiters: ((waterCups * ML_PER_CUP) / ML_PER_LITER).toFixed(1),
    waterSource: override.waterCups === undefined ? "formula" : "staff",
  };
}

/** المدخل الوحيد لأهداف المشترك الغذائية: رقم من إجاباته، أو سبب غيابه (القرار 145). */
export function resolveNutritionTargets(
  answers: NutritionAnswers,
  override: NutritionOverride = {},
): NutritionResult {
  if (answers.goal === "unsupported") return { status: "unsupported_goal" };
  const implausible = outOfRange(answers);
  if (implausible) return { status: "out_of_range", input: implausible };
  if (!isComplete(answers)) {
    return { status: "incomplete", missing: missingInputs(answers) };
  }
  const input: AdaptiveProfileInput = {
    gender: answers.sex,
    femaleStage: "standard",
    ageBracket: answers.ageBracket,
    dailyActivity: answers.dailyActivity,
    goalId: answers.goal,
    weightKg: answers.weightKg,
    daysPerWeek: answers.trainingDays,
  };
  return { status: "ready", targets: toTargets(input, override) };
}

export interface NutritionTargetSpan {
  readonly proteinGrams: NumericRange;
  readonly waterCups: NumericRange;
}

function span(values: readonly number[]): NumericRange {
  return { min: Math.min(...values), max: Math.max(...values) };
}

/**
 * أقل وأعلى ما تعطيه المعادلة لهذا الجنس عند هذه الأوزان، على كل الأهداف والأعمار ومستويات الحركة.
 * الأيام لا تدخل في البروتين ولا الماء (تدخل في السعرات وحدها)، فقيمة واحدة منها تكفي.
 */
function spanFor(gender: OnlineGender, weightsKg: readonly number[]): NutritionTargetSpan {
  const results = weightsKg.flatMap((weightKg) =>
    ONLINE_GOAL_IDS.flatMap((goalId) =>
      AGE_BRACKETS.flatMap((ageBracket) =>
        DAILY_ACTIVITIES.map((dailyActivity) =>
          computeAdaptiveNutrition({
            gender,
            femaleStage: "standard",
            ageBracket,
            dailyActivity,
            goalId,
            weightKg,
            daysPerWeek: NUTRITION_TRAINING_DAYS.max,
          }),
        ),
      ),
    ),
  );
  return {
    proteinGrams: span(results.map((result) => result.proteinGrams)),
    waterCups: span(results.map((result) => result.waterCups)),
  };
}

/**
 * المدى الذي يُقبل فيه تجاوز الموظف عند الحفظ: كل المشتركين المقبولة أوزانهم. القبول هنا لا يعني
 * التطبيق على كل مشترك، فـ`resolveNutritionTargets` يطبّق مدى جنسه ووزنه.
 * البروتين والماء لا ينقصان مع زيادة الوزن، فطرفا مدى الوزن يكفيان.
 */
export function nutritionTargetSpan(): NutritionTargetSpan {
  const spans = ONLINE_GENDERS.map((gender) => {
    const { min, max } = NUTRITION_WEIGHT_KG[gender];
    return spanFor(gender, [min, max]);
  });
  return {
    proteinGrams: span(spans.flatMap(({ proteinGrams: { min, max } }) => [min, max])),
    waterCups: span(spans.flatMap(({ waterCups: { min, max } }) => [min, max])),
  };
}
