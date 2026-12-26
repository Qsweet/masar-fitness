/**
 * بدء التجربة المجانية (القرار 184): صف واحد لكل بريد يحكمه القيد الفريد، ورسالتاها تُدرجان معه في المعاملة
 * نفسها. لا طلب ولا اشتراك ولا فاتورة.
 */
import { trialEndingNoticeAt, trialEndsAt } from "@masar/domain";
import type { Db } from "../client";
import type { Tx } from "../commerce/transaction";

export interface TrialStart {
  readonly email: string;
  readonly versionId: string;
  readonly days: number;
  readonly offersConsent: boolean;
  readonly now: Date;
}

export interface StartedTrial {
  readonly id: string;
  /** false: بدأت من قبل، فلا مدة جديدة. */
  readonly created: boolean;
}

/** ينتظر الإدراج المتزامن للبريد نفسه حتى يُعتمد، ثم يعود بتجربته. */
export async function startDigitalTrial(tx: Tx, input: TrialStart): Promise<StartedTrial> {
  const { email, versionId, days, offersConsent, now } = input;
  const expiresAt = trialEndsAt(now, days);
  const offersConsentedAt = offersConsent ? now : null;
  const { count } = await tx.digitalTrial.createMany({
    data: { email, versionId, days, startedAt: now, expiresAt, offersConsentedAt },
    skipDuplicates: true,
  });
  const { id } = await tx.digitalTrial.findUniqueOrThrow({
    where: { email },
    select: { id: true },
  });
  if (count === 0) {
    // عاد برابط جديد ووافق هذه المرة. تركُ المربع فارغًا ليس سحبًا: السحب بزره في صفحة التجربة
    if (offersConsent) {
      await tx.digitalTrial.updateMany({
        where: { id, offersConsentedAt: null, erasedAt: null },
        data: { offersConsentedAt },
      });
    }
    return { id, created: false };
  }
  const ending = trialEndingNoticeAt(expiresAt, days);
  await tx.digitalTrialMail.createMany({
    data: [
      { trialId: id, kind: "welcome", dueAt: now, nextAttemptAt: now, updatedAt: now },
      { trialId: id, kind: "ending", dueAt: ending, nextAttemptAt: ending, updatedAt: now },
    ],
  });
  return { id, created: true };
}

/** هل سبق لهذا البريد اشتراك مدفوع فُعّل، ولو انتهى أو استُرد؟ من سبق له فلا تجربة له. */
export async function hasGrantedEnrollment(client: Db | Tx, email: string): Promise<boolean> {
  const row = await client.digitalEnrollment.findFirst({
    where: { email, grantedAt: { not: null } },
    select: { orderId: true },
  });
  return row !== null;
}
