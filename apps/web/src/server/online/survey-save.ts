import "server-only";
import type { FemaleStage } from "@masar/domain";
import { redirect } from "next/navigation";
import type { FoodOption } from "@/features/online/food-catalog";
import { femaleStageFromAnswers } from "@/features/online/health-screening";
import { parseAnswer, type Answers, type QuestionKey } from "@/features/online/model";
import {
  resolveSurveyStage,
  resumeSurveyStage,
  stageAllowed,
  stageAnswerName,
  stageFields,
  surveyStageHref,
  type SurveyStage,
} from "@/features/online/survey-flow";
import { hasSurveyConsent, readMemberProfile, type ExtendedProfileMeta } from "./profile-reader";
import { getSurveyFoodCatalog } from "./survey-content";

const PROFILE_REVISION = /^\d{1,9}$/u;

/** صاحب الاستبيان: اشتراك، أو تجربة مجانية (القرار 184). */
export interface SurveyOwner {
  readonly id: string;
  readonly profile: unknown;
  readonly content: unknown;
}

export interface SurveyPaths {
  readonly survey: string;
  /** وجهة «احفظ وأكمل لاحقًا». */
  readonly exit: string;
}

type StoredProfile = ExtendedProfileMeta & Answers;

export interface StageSubmission {
  readonly next: StoredProfile;
  readonly femaleStage: FemaleStage | undefined;
  readonly revision: number;
}

function parseStage(form: FormData, fields: readonly QuestionKey[], food: readonly FoodOption[]) {
  const values: Answers = {};
  for (const question of fields) {
    const entries = form.getAll(stageAnswerName(question));
    if (!entries.every((entry) => typeof entry === "string")) return undefined;
    const answer = parseAnswer(question, entries, food);
    if (answer === undefined) return undefined;
    values[question] = answer;
  }
  return values;
}

function submittedStage(value: FormDataEntryValue | null, survey: string): SurveyStage {
  if (typeof value !== "string") redirect(survey);
  const stage = resolveSurveyStage(value);
  // معرّف مرحلة لا وجود له يعيده `resolveSurveyStage` إلى غيره
  return stage?.id === value ? stage : redirect(survey);
}

function unavailableHref(stage: SurveyStage, fromReview: boolean, survey: string) {
  const query = new URLSearchParams({ notice: "unavailable" });
  if (fromReview) query.set("from", "review");
  return `${surveyStageHref(stage, false, survey)}?${query.toString()}`;
}

/** يقرأ مرحلة مرسلة ويضمها إلى الملف المحفوظ. الناقص أو المرفوض يعيد صاحبه إلى مكانه، ولا يُكتب شيء هنا. */
export function readStageSubmission(
  form: FormData,
  owner: SurveyOwner,
  paths: SurveyPaths,
): StageSubmission {
  const stage = submittedStage(form.get("stage"), paths.survey);
  const { answers, meta } = readMemberProfile(owner.id, owner.profile);
  if (!stageAllowed(stage, answers, meta.femaleStage)) redirect(paths.survey);
  const unavailable = unavailableHref(stage, form.get("return") === "review", paths.survey);
  const incomplete = form.get("intent") === "exit" ? paths.exit : unavailable;
  if (!hasSurveyConsent(answers) && form.get("consent") !== "yes") redirect(incomplete);

  const food = getSurveyFoodCatalog(stage, owner.content, answers);
  const changes = parseStage(form, stageFields(stage, answers, meta.femaleStage), food);
  if (changes === undefined) redirect(incomplete);
  const revision = form.get("revision");
  if (typeof revision !== "string" || !PROFILE_REVISION.test(revision)) redirect(unavailable);
  const next = { ...meta, ...answers, ...changes, ...femaleStageFromAnswers(changes) };
  return { next, femaleStage: next.femaleStage, revision: Number(revision) };
}

/** بعد الكتابة: الخروج، أو أول مرحلة ناقصة، أو المراجعة. */
export function afterStage(
  form: FormData,
  { next, femaleStage }: StageSubmission,
  paths: SurveyPaths,
): never {
  if (form.get("intent") === "exit") redirect(`${paths.exit}?notice=saved`);
  redirect(surveyStageHref(resumeSurveyStage(next, femaleStage), false, paths.survey));
}
