import { surveyText } from "@/i18n/dictionaries/online-ar";
import type { surveyFlowCopy } from "@/i18n/dictionaries/survey-flow-ar";
import type { Answers, QuestionKey } from "./model";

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
  { id: "finish", fields: ["equipment", "experience", "safety"] },
];

export type SurveyStage = (typeof surveyStages)[number];

const BASE = "/online/survey";
const LEGACY_INDEX = /^\d{1,2}$/u;
const questionOrder = Object.keys(surveyText) as QuestionKey[];

export function stageComplete(stage: SurveyStage, answers: Answers) {
  return stage.fields.every((question) => answers[question] !== undefined);
}

export function resumeSurveyStage(answers: Answers) {
  return surveyStages.find((stage) => !stageComplete(stage, answers));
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

export function stageAllowed(stage: SurveyStage, answers: Answers) {
  const resume = resumeSurveyStage(answers);
  return resume === undefined || surveyStages.indexOf(stage) <= surveyStages.indexOf(resume);
}

export function surveyStageHref(stage?: SurveyStage, fromReview = false) {
  return stage === undefined
    ? `${BASE}/review`
    : `${BASE}/${stage.id}${fromReview ? "?from=review" : ""}`;
}

export function stageAnswerName(question: QuestionKey) {
  return `answer:${question}`;
}
