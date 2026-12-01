import "server-only";

import { buildFoodCatalog, type FoodOption } from "@/features/online/food-catalog";
import { programSchema, type Answers } from "@/features/online/model";
import type { SurveyStage } from "@/features/online/survey-flow";

export function getSurveyFoodCatalog(
  stage: SurveyStage,
  content: unknown,
  answers: Answers,
): FoodOption[] {
  if (!stage.fields.includes("foods") && !stage.fields.includes("avoid")) return [];
  const saved = stage.fields.includes("foods") ? answers.foods : answers.avoid;
  return buildFoodCatalog(programSchema.parse(content).meals, Array.isArray(saved) ? saved : []);
}
