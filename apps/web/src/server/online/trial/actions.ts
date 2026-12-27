"use server";

import { notFound, redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { YALLA_TRIAL_PATH } from "@/config/routes";
import { completedSurvey, EMAIL_LENGTH_MAX } from "@/features/online/model";
import { online } from "@/i18n/dictionaries/online-ar";
import type { TrialNotice } from "@/i18n/dictionaries/trial-ar";
import { requestIp } from "../../checkout/throttle";
import { getDb } from "../../db";
import { logger } from "../../logger";
import { mailConfig } from "../config";
import { readMemberProfile } from "../profile-reader";
import { parseSet, SET_REFUSED, type InstantSetInput, type InstantSetResult } from "../set-input";
import { afterStage, readStageSubmission } from "../survey-save";
import { allowSignInClaim, allowTrialLink } from "../throttle";
import { protect } from "../vault";
import { issueTrialLink, openTrialLink } from "./entry";
import { eraseTrialData } from "./erase";
import { postTrialMail } from "./mail";
import { trialLinkMail } from "./mail-text";
import { requireTrialTraining } from "./portal";
import { clearTrialSession, currentTrial, requireOpenTrial, requireTrial } from "./session";
import { trialProgram, trialServicesReady } from "./settings";
import { trialTerms } from "./terms";

const SURVEY = `${YALLA_TRIAL_PATH}/survey`;
const PATHS = { survey: SURVEY, exit: YALLA_TRIAL_PATH } as const;

function back(notice: TrialNotice): never {
  redirect(`${YALLA_TRIAL_PATH}?notice=${notice}`);
}

const requestSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email().max(EMAIL_LENGTH_MAX)),
  adult: z.literal("yes"),
});

/** يعمل بعد الرد وعلى كل بريد بالخطوات نفسها، فلا يكشف الرد ولا زمنه شيئًا عن صاحبه. */
async function mailTrialLink(
  mail: NonNullable<ReturnType<typeof mailConfig>>,
  email: string,
  days: number,
): Promise<void> {
  try {
    const token = await issueTrialLink(email);
    const outcome = await postTrialMail(mail, email, trialLinkMail(token, days), {
      template: "masar_online_trial_link",
    });
    if (outcome.kind === "accepted") return;
    logger.error(
      "online.trial_link_mail_failed",
      "status" in outcome ? { status: outcome.status } : { reason: outcome.reason },
    );
  } catch (error) {
    logger.error("online.trial_link_mail_failed", { error });
  }
}

/**
 * طلب الرابط. الرد واحد لبريد جديد أو مستعمل أو مشترك أو بلغ حدًا، ونصه يذكر الحد: فلا يُعرف أن غيره طلب لهذا
 * البريد، ولا وعد برسالة لن تخرج.
 */
export async function requestTrial(form: FormData): Promise<void> {
  const terms = (await trialTerms()) ?? notFound();
  const mail = mailConfig();
  // الصفحة نفسها تقول إن التجربة غير متاحة: لا وعد برسالة لن تخرج
  if (mail === null || !trialServicesReady() || (await trialProgram()) === null) {
    redirect(YALLA_TRIAL_PATH);
  }
  const parsed = requestSchema.safeParse({ email: form.get("email"), adult: form.get("adult") });
  if (!parsed.success) back("invalid");
  const { email } = parsed.data;
  const decision = await allowTrialLink(await requestIp(), email);
  if (decision === "unavailable") back("service_off");
  if (decision === "allowed") after(() => mailTrialLink(mail, email, terms.days));
  back("sent");
}

/**
 * زر في الصفحة لا فتح الرابط نفسه: قارئ البريد الآلي لا يبدأ تجربة أحد. وموافقة العروض هنا وحدها: من وصل إلى الزر
 * بيده رابط من بريده، أما نموذج الطلب فيملؤه أي أحد ببريد غيره.
 */
export async function openTrial(form: FormData): Promise<void> {
  const terms = (await trialTerms()) ?? notFound();
  const decision = await allowSignInClaim(await requestIp());
  if (decision !== "allowed") back(decision === "limited" ? "limited" : "service_off");
  const proof = form.get("proof");
  const opened = await openTrialLink(typeof proof === "string" ? proof : "", {
    days: terms.days,
    offersConsent: form.get("offers") === "yes",
  });
  // نقرة ثانية على رابط فتحته الأولى في المتصفح نفسه
  if (opened === "opened" || (opened === "invalid" && (await currentTrial()) !== null)) {
    redirect(YALLA_TRIAL_PATH);
  }
  back(opened === "invalid" ? "expired" : opened);
}

export async function saveTrialSurvey(form: FormData): Promise<void> {
  const { trial } = await requireOpenTrial();
  const { id, profile, offer } = trial;
  const submission = readStageSubmission(form, { id, profile, content: offer.content }, PATHS);
  const saved = await getDb().digitalTrial.updateMany({
    where: { id, profileRevision: submission.revision, mergedAt: null },
    data: {
      profile: protect(submission.next, `profile:${id}`),
      profileRevision: { increment: 1 },
      surveyCompletedAt: trial.surveyCompletedAt,
    },
  });
  if (saved.count !== 1) redirect(`${SURVEY}?notice=conflict`);
  afterStage(form, submission, PATHS);
}

export async function applyTrialAnswers(form: FormData): Promise<void> {
  const { trial } = await requireOpenTrial();
  const { answers, meta } = readMemberProfile(trial.id, trial.profile);
  if (!completedSurvey(answers, meta.femaleStage)) redirect(SURVEY);
  const revision = z.coerce.number().int().min(0).safeParse(form.get("revision"));
  const changed = await getDb().digitalTrial.updateMany({
    where: { id: trial.id, profileRevision: revision.data ?? -1, mergedAt: null },
    data: { surveyCompletedAt: new Date(), profileRevision: { increment: 1 } },
  });
  if (changed.count !== 1) redirect(`${SURVEY}?notice=conflict`);
  back("saved");
}

export async function trialActivity(form: FormData): Promise<void> {
  const { trial, active } = await requireTrialTraining();
  if (form.get("key") !== active.key) redirect(YALLA_TRIAL_PATH);
  const key = { trialId: trial.id, activityKey: active.key };
  const now = new Date();
  if (form.get("mode") === "finish") {
    await getDb().$transaction(async (tx) => {
      const { count } = await tx.digitalTrialActivity.updateMany({
        where: { ...key, completedAt: null },
        data: { completedAt: now },
      });
      // تمرين لم يبدأ لا يُحسب تفاعلًا
      if (count === 0) return;
      await tx.digitalTrial.updateMany({
        where: { id: trial.id, firstCompletedAt: null },
        data: { firstCompletedAt: now },
      });
    });
    back("saved");
  }
  await getDb().digitalTrialActivity.upsert({
    where: { trialId_activityKey: key },
    create: { ...key, startedAt: now },
    update: {},
  });
  redirect(`${YALLA_TRIAL_PATH}/workout`);
}

export async function saveTrialSet(input: InstantSetInput): Promise<InstantSetResult> {
  const { trial, active } = await requireTrialTraining();
  const set = parseSet(input);
  if (set === null || input.activityKey !== active.key) return SET_REFUSED;
  const { blockIndex, setNumber, ...values } = set;
  const key = { trialId: trial.id, activityKey: active.key, blockIndex, setNumber };
  const completedAt = new Date();
  await getDb().digitalTrialSet.upsert({
    where: { trialId_activityKey_blockIndex_setNumber: key },
    create: { ...key, ...values, completedAt },
    update: { ...values, completedAt },
  });
  return { ok: true, set };
}

/** تعمل بعد نهاية التجربة أيضًا. */
export async function eraseTrial(form: FormData): Promise<void> {
  const { trial } = await requireTrial();
  if (form.get("confirm") !== online.deleteProfile) redirect(YALLA_TRIAL_PATH);
  await getDb().$transaction((tx) => eraseTrialData(tx, trial.email));
  back("erased");
}

export async function stopTrialOffers(): Promise<void> {
  const { trial } = await requireTrial();
  await getDb().digitalTrial.update({
    where: { id: trial.id },
    data: { offersConsentedAt: null },
  });
  back("offers_stopped");
}

export async function leaveTrial(): Promise<void> {
  await requireTrial();
  await clearTrialSession();
  redirect(YALLA_TRIAL_PATH);
}
