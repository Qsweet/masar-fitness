"use server";

import { redirect } from "next/navigation";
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
import { femaleStageFromAnswers } from "@/features/online/health-screening";
import type { FoodOption } from "@/features/online/food-catalog";
import { getDb } from "../db";
import { requireEnrollment } from "./auth";
import { hasSurveyConsent, readMemberProfile } from "./portal";
import { getSurveyFoodCatalog } from "./survey-content";
import { protect } from "./vault";

const PROFILE_REVISION = /^\d{1,9}$/u;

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

function submittedStage(value: FormDataEntryValue | null) {
  if (typeof value !== "string") redirect("/online/survey");
  const stage = resolveSurveyStage(value);
  if (stage?.id !== value) redirect("/online/survey");
  return stage;
}

function unavailableHref(stage: SurveyStage, fromReview: boolean) {
  const query = new URLSearchParams({ notice: "unavailable" });
  if (fromReview) query.set("from", "review");
  return `${surveyStageHref(stage)}?${query.toString()}`;
}

function redirectOnIncomplete(wantsExit: boolean, unavailable: string): never {
  redirect(wantsExit ? "/online/today" : unavailable);
}

export async function saveSurveyStage(form: FormData) {
  const profile = await requireEnrollment();
  const stage = submittedStage(form.get("stage"));

  const { answers, meta } = readMemberProfile(profile.orderId, profile.profile);
  if (!stageAllowed(stage, answers, meta.femaleStage)) redirect("/online/survey");
  const unavailable = unavailableHref(stage, form.get("return") === "review");
  const wantsExit = form.get("intent") === "exit";
  if (!hasSurveyConsent(answers) && form.get("consent") !== "yes") {
    redirectOnIncomplete(wantsExit, unavailable);
  }

  const food = getSurveyFoodCatalog(stage, profile.offer.content, answers);
  const changes = parseStage(form, stageFields(stage, answers, meta.femaleStage), food);
  if (changes === undefined) redirectOnIncomplete(wantsExit, unavailable);
  const revision = form.get("revision");
  if (typeof revision !== "string" || !PROFILE_REVISION.test(revision)) redirect(unavailable);

  const next = { ...meta, ...answers, ...changes, ...femaleStageFromAnswers(changes) };
  const saved = await getDb().digitalEnrollment.updateMany({
    where: { orderId: profile.orderId, profileRevision: Number(revision) },
    data: {
      profile: protect(next, `profile:${profile.orderId}`),
      profileRevision: { increment: 1 },
      surveyCompletedAt: profile.surveyCompletedAt,
    },
  });
  if (saved.count !== 1) redirect("/online/survey?notice=conflict");
  if (form.get("intent") === "exit") redirect("/online/today?notice=saved");
  redirect(surveyStageHref(resumeSurveyStage(next, next.femaleStage)));
}
