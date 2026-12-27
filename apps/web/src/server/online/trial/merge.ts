import "server-only";
import { ensureTransaction, Prisma } from "@masar/db";
import { programSchema } from "@/features/online/model";
import { getDb } from "../../db";
import { logger } from "../../logger";
import { mergeProfile } from "../account-merge";
import { lockEnrollmentAccess, type ProofTx } from "../email-proof";
import { stopTrialMails } from "./erase";

/** يقفل تجربة البريد إن لم تُنقل من قبل: نقلان متزامنان لا يكتبان مرتين. */
async function lockTrial(tx: ProofTx, email: string) {
  const [row] = await tx.$queryRaw<{ id: string }[]>`
    SELECT id::text FROM digital_trials WHERE email = ${email} AND merged_at IS NULL FOR UPDATE`;
  return row === undefined
    ? null
    : tx.digitalTrial.findUniqueOrThrow({
        where: { id: row.id },
        include: { activity: true, sets: true },
      });
}

type LockedTrial = NonNullable<Awaited<ReturnType<typeof lockTrial>>>;

/** تمارين التجربة وجولاتها التي في برنامج الاشتراك. ما سُجّل في الاشتراك لا يُستبدل. */
async function moveTraining(tx: ProofTx, trial: LockedTrial, orderId: string, content: unknown) {
  const keys = new Set(programSchema.parse(content).sessions.map(({ key }) => key));
  const known = ({ activityKey }: { readonly activityKey: string }) => keys.has(activityKey);
  await tx.digitalActivity.createMany({
    data: trial.activity.filter(known).map(({ activityKey, startedAt, completedAt }) => ({
      orderId,
      activityKey,
      startedAt,
      completedAt,
    })),
    skipDuplicates: true,
  });
  await tx.digitalWorkoutSet.createMany({
    data: trial.sets.filter(known).map((set) => ({
      orderId,
      activityKey: set.activityKey,
      blockIndex: set.blockIndex,
      setNumber: set.setNumber,
      reps: set.reps,
      weightTenths: set.weightTenths,
      rpe: set.rpe,
      completedAt: set.completedAt,
    })),
    skipDuplicates: true,
  });
}

/** ملف التجربة إلى الاشتراك بقواعد القرار 180: الأشد يغلب، ويُسأل عن السلامة من جديد. */
async function moveProfile(
  tx: ProofTx,
  trial: LockedTrial,
  account: {
    readonly orderId: string;
    readonly profile: unknown;
    readonly surveyCompletedAt: Date | null;
  },
): Promise<string | null> {
  const added = {
    orderId: trial.id,
    profile: trial.profile,
    surveyCompletedAt: trial.surveyCompletedAt,
  };
  if (trial.profile === null) return null;
  const { profile, surveyCompletedAt, moved } = mergeProfile(account, added);
  await tx.digitalEnrollment.update({
    where: { orderId: account.orderId },
    data: {
      profile: typeof profile === "string" ? profile : Prisma.DbNull,
      surveyCompletedAt,
      profileRevision: { increment: 1 },
    },
  });
  // ملف لا يُقرأ يبقى مختومًا على صف التجربة، ويشمله حذف البيانات
  return moved ? null : trial.profile;
}

/** ينقل بيانات تجربة البريد إلى اشتراك أثبت صاحبه البريد نفسه. الأيام المتبقية لا تُضاف. */
async function mergeTrial(tx: ProofTx, orderId: string): Promise<void> {
  await lockEnrollmentAccess(tx, orderId);
  const account = await tx.digitalEnrollment.findUniqueOrThrow({
    where: { orderId },
    select: {
      orderId: true,
      email: true,
      profile: true,
      surveyCompletedAt: true,
      offer: { select: { content: true } },
    },
  });
  const trial = await lockTrial(tx, account.email);
  if (trial === null) return;
  const profile = await moveProfile(tx, trial, account);
  await moveTraining(tx, trial, orderId, account.offer.content);
  const where = { trialId: trial.id };
  await tx.digitalTrialActivity.deleteMany({ where });
  await tx.digitalTrialSet.deleteMany({ where });
  await tx.digitalTrialSession.deleteMany({ where });
  await tx.digitalTrial.update({
    where: { id: trial.id },
    data: {
      profile,
      profileRevision: { increment: 1 },
      surveyCompletedAt: null,
      offersConsentedAt: null,
      mergedAt: new Date(),
    },
  });
  await stopTrialMails(tx, account.email, "converted");
}

/**
 * بعد فتح الاشتراك بإثبات البريد، وفي معاملة وحدها: عطل النقل لا يمنع مشتركًا من الدخول، ويُعاد في دخوله التالي
 * بالبريد.
 */
export async function importTrial(orderId: string): Promise<void> {
  try {
    await ensureTransaction(getDb(), (tx) => mergeTrial(tx, orderId));
  } catch (error) {
    logger.error("online.trial_merge_failed", { orderId, error });
  }
}
