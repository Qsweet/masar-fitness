import {
  resolveNutritionTargets,
  type AgeBracket,
  type DailyActivity,
  type NutritionAnswers,
  type NutritionOverride,
  type NutritionResult,
  type OnlineGoalId,
} from "@masar/domain";
import { nutritionText } from "@/i18n/dictionaries/nutrition-ar";
import type { ExtendedProfileMeta } from "@/server/online/profile-reader";
import type { Answers } from "./model";

/**
 * صفحة الشراء ومحرر الحساب القديمان كانا يحفظان هاتين القيمتين لمن لم يختر شيئًا،
 * فلا تُعتمدان إلا إذا أكّدهما المشترك في محرر الحساب. القيم الأخرى لا تأتي إلا من اختيار.
 */
const LEGACY_DEFAULT_AGE: AgeBracket = "18_30";
const LEGACY_DEFAULT_ACTIVITY: DailyActivity = "moderate";

/** الأهداف التي لها معاملات في المعادلة. «لياقة» و«تنظيم يومي» تنتظران قرار المالك (القرار 145). */
const GOAL_BY_ANSWER: ReadonlyMap<string, OnlineGoalId> = new Map([
  ["حرق الدهون", "fat_loss"],
  ["بناء العضل", "muscle"],
  ["قوة", "strength"],
]);

export function confirmedAge(meta: ExtendedProfileMeta): AgeBracket | undefined {
  const isKnown =
    meta.ageBracket !== LEGACY_DEFAULT_AGE || meta.confirmedInputs?.includes("ageBracket");
  return isKnown ? meta.ageBracket : undefined;
}

export function confirmedActivity(meta: ExtendedProfileMeta): DailyActivity | undefined {
  const isKnown =
    meta.dailyActivity !== LEGACY_DEFAULT_ACTIVITY ||
    meta.confirmedInputs?.includes("dailyActivity");
  return isKnown ? meta.dailyActivity : undefined;
}

function goalOf({ goal }: Answers): NutritionAnswers["goal"] {
  if (typeof goal !== "string") return undefined;
  return GOAL_BY_ANSWER.get(goal) ?? "unsupported";
}

function trainingDaysOf({ days }: Answers): number | undefined {
  const count = Array.isArray(days) ? new Set(days).size : 0;
  return count > 0 ? count : undefined;
}

export interface NutritionFacts {
  readonly answers: Answers;
  readonly meta: ExtendedProfileMeta;
  /** ناتج بوابة السلامة على الخادم (القرار 142). */
  readonly foodCleared: boolean;
  readonly program: { readonly targetOverride?: NutritionOverride | undefined };
}

export interface WeightMeasurement {
  /** يوم القياس بتوقيت الرياض، `YYYY-MM-DD`. */
  readonly day: string;
  readonly kg: number;
}

export type NutritionBlocker =
  | Exclude<NutritionResult, { status: "ready" }>
  | { readonly status: "withheld" };
export type ReadyNutrition = Extract<NutritionResult, { status: "ready" }> & {
  readonly weighedOn: string;
};
export type MemberNutrition = NutritionBlocker | ReadyNutrition;

const WEIGHT_DATE = new Intl.DateTimeFormat("ar-SA-u-ca-gregory", {
  dateStyle: "long",
  timeZone: "UTC",
});

/** اليوم محفوظ بتوقيت الرياض أصلًا، فيُقرأ ويُكتب بـUTC كي لا يتحرك. */
export function weightNote(day: string): string {
  return nutritionText.weightNote.replace("{date}", WEIGHT_DATE.format(new Date(day)));
}

/**
 * أهداف المشترك في كل الشاشات من هنا وحدها.
 *
 * الوزن آخر قياس سجّله المشترك. وزن صفحة الشراء (`initialWeightKg`) لا يُستعمل: كان يبدأ من 82 أو 64
 * افتراضيًا ولا يمكن تمييز المختار منه. والجنس إجابة الفحص لا الهوية البصرية، والهدف إجابة الاستبيان
 * لا `goalId` المزروع عند الشراء.
 */
export function memberNutrition(
  { answers, meta, foodCleared, program }: NutritionFacts,
  latest: WeightMeasurement | undefined,
): MemberNutrition {
  if (!foodCleared) return { status: "withheld" };
  const result = resolveNutritionTargets(
    {
      sex: answers.sex === "male" || answers.sex === "female" ? answers.sex : undefined,
      goal: goalOf(answers),
      ageBracket: confirmedAge(meta),
      dailyActivity: confirmedActivity(meta),
      weightKg: latest?.kg,
      trainingDays: trainingDaysOf(answers),
    },
    program.targetOverride,
  );
  if (result.status !== "ready") return result;
  return latest
    ? { ...result, weighedOn: latest.day }
    : { status: "incomplete", missing: ["weightKg"] };
}
