import "server-only";
import type { ProofTx } from "../email-proof";

/**
 * يحذف ما كتبه صاحب البريد في تجربته: ملفه وتمارينه وجولاته، ويوقف رسائلها. يبقى الصف ببريده ومدته: هو ما يمنع
 * تجربة ثانية.
 */
export async function eraseTrialData(tx: ProofTx, email: string): Promise<void> {
  const now = new Date();
  await tx.digitalTrial.updateMany({
    where: { email },
    data: {
      profile: null,
      profileRevision: { increment: 1 },
      surveyCompletedAt: null,
      offersConsentedAt: null,
      firstCompletedAt: null,
      erasedAt: now,
    },
  });
  const where = { trial: { email } };
  await tx.digitalTrialActivity.deleteMany({ where });
  await tx.digitalTrialSet.deleteMany({ where });
  await tx.digitalTrialLink.deleteMany({ where: { email } });
  await stopTrialMails(tx, email, "erased");
}

/** ما لم يخرج بعد لا يُرسل. رسالة في يد العامل الآن يعيد فحصها قبل الإرسال. */
export async function stopTrialMails(tx: ProofTx, email: string, reason: string): Promise<void> {
  await tx.digitalTrialMail.updateMany({
    where: { trial: { email }, state: "pending" },
    data: { state: "skipped", lastReason: reason, updatedAt: new Date() },
  });
}
