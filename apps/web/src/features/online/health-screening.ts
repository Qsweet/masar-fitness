import {
  resolveHealthClearance,
  type FemaleStage,
  type HealthClearance,
  type OnlineGender,
  type ScreeningAnswer,
} from "@masar/domain";
import type { PregnancyAnswer } from "@/i18n/dictionaries/health-screening-ar";
import type { Answers } from "./model";

/**
 * قاعدة تنتظر قرار المالك (القرار 142): هل تُحجب السعرات والوجبات عمّن سبب إيقافه إصابة لا حمل؟
 * `false` يبقي له الوجبات وقائمة المقاضي، والتمرين والمسوحات تبقى مغلقة في الحالين.
 */
const INJURY_BLOCKS_MEALS = true;

const SAFETY_CLEAR = "لا";
const SAFETY_MEANING: ReadonlyMap<unknown, ScreeningAnswer> = new Map([
  [SAFETY_CLEAR, "clear"],
  ["نعم", "risk"],
  ["أفضل عدم الإجابة", "undisclosed"],
]);

interface PregnancyMeaning {
  readonly answer: ScreeningAnswer;
  /** المرحلة التي تعنيها الإجابة. بلاها تبقى المرحلة المحفوظة كما هي. */
  readonly stage?: FemaleStage;
}

const PREGNANCY_MEANING: Readonly<Record<PregnancyAnswer, PregnancyMeaning>> = {
  none: { answer: "clear", stage: "standard" },
  pregnant: { answer: "risk", stage: "pregnant" },
  postpartum: { answer: "risk", stage: "postpartum_nursing" },
  undisclosed: { answer: "undisclosed" },
};

function pregnancyMeaning(answers: Answers): PregnancyMeaning | undefined {
  const { pregnancy } = answers;
  return typeof pregnancy === "string" && Object.hasOwn(PREGNANCY_MEANING, pregnancy)
    ? PREGNANCY_MEANING[pregnancy as PregnancyAnswer]
    : undefined;
}

/** إجابة الفحص وحدها. `meta.gender` هوية بصرية لها قيمة افتراضية لم يخترها أحد، فلا يُعتد بها هنا. */
function declaredSex({ sex }: Answers): OnlineGender | undefined {
  return sex === "male" || sex === "female" ? sex : undefined;
}

export interface StoredScreening {
  readonly answers: Answers;
  readonly femaleStage: FemaleStage | undefined;
  readonly surveyCompletedAt: Date | null;
}

/** يفسّر إجابات الملف لبوابة السلامة. قيمة غير معروفة تُعامل كسؤال بلا إجابة. */
export function memberHealthClearance(stored: StoredScreening): HealthClearance {
  return resolveHealthClearance({
    completed: stored.surveyCompletedAt !== null,
    sex: declaredSex(stored.answers),
    safety: SAFETY_MEANING.get(stored.answers.safety),
    pregnancy: pregnancyMeaning(stored.answers)?.answer,
    femaleStage: stored.femaleStage,
  });
}

/** السعرات والوجبات وقائمة المقاضي: من اجتاز البوابة، ومعه صاحب الإصابة إن قرر المالك ذلك. */
export function mealsAllowed(
  stored: StoredScreening,
  injuryBlocksMeals = INJURY_BLOCKS_MEALS,
): boolean {
  const clearance = memberHealthClearance(stored);
  if (clearance !== "review" || injuryBlocksMeals) return clearance === "cleared";
  const answers = { ...stored.answers, safety: SAFETY_CLEAR };
  return memberHealthClearance({ ...stored, answers }) === "cleared";
}

/** المرحلة التي تعنيها إجابة الفحص. «أفضل عدم الإجابة» لا تغيّر المرحلة المحفوظة. */
export function femaleStageFromAnswers(changes: Answers): { femaleStage?: FemaleStage } {
  const stage = pregnancyMeaning(changes)?.stage;
  return stage === undefined ? {} : { femaleStage: stage };
}
