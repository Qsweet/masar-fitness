import type { FemaleStage } from "@masar/domain";
import { surveyText } from "@/i18n/dictionaries/online-ar";
import type { surveyFlowCopy } from "@/i18n/dictionaries/survey-flow-ar";
import { asksQuestion, hasAnswer, type Answers, type QuestionKey } from "./model";

type StageId = keyof typeof surveyFlowCopy.stageCopy;

interface SurveyStageConfig {
  readonly id: StageId;
  readonly fields: readonly QuestionKey[];
}

export const surveyStages: readonly SurveyStageConfig[] = [
  { id: "start", fields: ["goal", "routine"] },
  { id: "rhythm", fields: ["wake", "sleep"] },
  { id: "meal-times", fields: ["breakfast", "lunch", "dinner", "snacks", "cooking"] },
  { id: "favorites", fields: ["foods"] },
  { id: "exclude", fields: ["avoid"] },
  { id: "food-safety", fields: ["allergy", "intolerance"] },
  { id: "training", fields: ["training", "days"] },
  { id: "finish", fields: ["equipment", "experience", "safety", "sex", "pregnancy"] },
];

export type SurveyStage = (typeof surveyStages)[number];

/** مسار الاستبيان للمشترك. التجربة المجانية تمرر مسارها (القرار 184). */
export const SURVEY_PATH = "/online/survey";
const LEGACY_INDEX = /^\d{1,2}$/u;
const questionOrder = Object.keys(surveyText) as QuestionKey[];

type Stage = FemaleStage | undefined;

/** أسئلة المرحلة التي تخص هذا المشترك. */
export function stageFields(stage: SurveyStage, answers: Answers, femaleStage: Stage) {
  return stage.fields.filter((question) => asksQuestion(question, answers, femaleStage));
}

export function stageComplete(stage: SurveyStage, answers: Answers, femaleStage: Stage) {
  return stageFields(stage, answers, femaleStage).every((question) => hasAnswer(question, answers));
}

export function resumeSurveyStage(answers: Answers, femaleStage: Stage) {
  return surveyStages.find((stage) => !stageComplete(stage, answers, femaleStage));
}

export function resolveSurveyStage(segment: string) {
  if (LEGACY_INDEX.test(segment)) {
    const question = questionOrder[Number(segment)];
    return question === undefined
      ? undefined
      : surveyStages.find(({ fields }) => fields.includes(question));
  }
  return surveyStages.find(({ id }) => id === segment);
}

export function stageAllowed(stage: SurveyStage, answers: Answers, femaleStage: Stage) {
  const resume = resumeSurveyStage(answers, femaleStage);
  return resume === undefined || surveyStages.indexOf(stage) <= surveyStages.indexOf(resume);
}

export function surveyStageHref(stage?: SurveyStage, fromReview = false, base = SURVEY_PATH) {
  return stage === undefined
    ? `${base}/review`
    : `${base}/${stage.id}${fromReview ? "?from=review" : ""}`;
}

export function stageAnswerName(question: QuestionKey) {
  return `answer:${question}`;
}
