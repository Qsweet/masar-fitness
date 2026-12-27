"use server";

import { redirect } from "next/navigation";
import { SURVEY_PATH } from "@/features/online/survey-flow";
import { getDb } from "../db";
import { requireEnrollment } from "./auth";
import { afterStage, readStageSubmission } from "./survey-save";
import { protect } from "./vault";

const PATHS = { survey: SURVEY_PATH, exit: "/online/today" } as const;

export async function saveSurveyStage(form: FormData) {
  const profile = await requireEnrollment();
  const owner = { id: profile.orderId, profile: profile.profile, content: profile.offer.content };
  const submission = readStageSubmission(form, owner, PATHS);
  const saved = await getDb().digitalEnrollment.updateMany({
    where: { orderId: profile.orderId, profileRevision: submission.revision },
    data: {
      profile: protect(submission.next, `profile:${profile.orderId}`),
      profileRevision: { increment: 1 },
      surveyCompletedAt: profile.surveyCompletedAt,
    },
  });
  if (saved.count !== 1) redirect(`${SURVEY_PATH}?notice=conflict`);
  afterStage(form, submission, PATHS);
}
