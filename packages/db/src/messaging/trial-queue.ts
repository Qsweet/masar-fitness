/**
 * طابور رسالتي التجربة المجانية (القرار 184): الترحيب وقرب النهاية. الحجز والإعادة والكنس بقواعد طابور الإيصالات
 * (`receipt-queue.ts`): ما قد يكون وصل لا يُعاد آليًا.
 */
import { randomUUID } from "node:crypto";
import { MESSAGE_INTERRUPTED, MESSAGE_TOO_OLD } from "@masar/domain";
import type { Db } from "../client";
import { messageSweepTimes, type MessageResult } from "./receipt-queue";

export type TrialMailKind = "welcome" | "ending";

export interface TrialMailClaim {
  readonly trialId: string;
  readonly kind: TrialMailKind;
  /** يشمل هذه المحاولة. */
  readonly attempts: number;
  readonly claimToken: string;
}

/** يحجز رسالة واحدة حان وقتها، الأقدم أولًا. الاختيار في CTE مُجسَّد كما في `claimOrderReceipt` (ENG-093). */
export async function claimTrialMail(db: Db, now: Date): Promise<TrialMailClaim | null> {
  const token = randomUUID();
  const rows = await db.$queryRaw<{ trial_id: string; kind: TrialMailKind; attempts: number }[]>`
    WITH due AS MATERIALIZED (
      SELECT trial_id, kind FROM digital_trial_mails
      WHERE state = 'pending' AND next_attempt_at <= ${now}
      ORDER BY next_attempt_at, trial_id, kind LIMIT 1 FOR UPDATE SKIP LOCKED)
    UPDATE digital_trial_mails q SET state = 'sending', attempts = q.attempts + 1,
      attempted_at = ${now}, claim_token = ${token}::uuid, updated_at = ${now}
    FROM due WHERE q.trial_id = due.trial_id AND q.kind = due.kind
    RETURNING q.trial_id::text, q.kind, q.attempts`;
  const row = rows[0];
  return row === undefined
    ? null
    : { trialId: row.trial_id, kind: row.kind, attempts: row.attempts, claimToken: token };
}

const STATE_BY_DECISION = {
  sent: "sent",
  retry: "pending",
  review: "review",
  skipped: "skipped",
} as const;

/** يكتب النتيجة برمز الحجز نفسه. false: الحجز انقضى ونُقل الصف إلى المراجعة. */
export async function finishTrialMail(
  db: Db,
  claim: TrialMailClaim,
  { decision, status }: MessageResult,
  now: Date,
): Promise<boolean> {
  const updated = await db.$executeRaw`
    UPDATE digital_trial_mails SET state = ${STATE_BY_DECISION[decision.kind]},
      claim_token = NULL, next_attempt_at = ${decision.kind === "retry" ? decision.at : now},
      sent_at = ${decision.kind === "sent" ? now : null}, last_status = ${status},
      last_reason = ${decision.kind === "sent" ? null : decision.reason}, updated_at = ${now}
    WHERE trial_id = ${claim.trialId}::uuid AND kind = ${claim.kind} AND state = 'sending'
      AND claim_token = ${claim.claimToken}::uuid`;
  return updated === 1;
}

/** الحجز المنقضي وما فات موعده بأقصى العمر إلى المراجعة: ضبط البريد لاحقًا لا يرسل ترحيبًا قديمًا. */
export async function sweepTrialMails(db: Db, now: Date): Promise<number> {
  const { stuck, stale } = messageSweepTimes(now);
  const interrupted = await db.$executeRaw`
    UPDATE digital_trial_mails SET state = 'review', claim_token = NULL,
      last_reason = ${MESSAGE_INTERRUPTED}, updated_at = ${now}
    WHERE state = 'sending' AND attempted_at < ${stuck}`;
  const old = await db.$executeRaw`
    UPDATE digital_trial_mails SET state = 'review', last_reason = ${MESSAGE_TOO_OLD},
      updated_at = ${now}
    WHERE state = 'pending' AND due_at < ${stale}`;
  return interrupted + old;
}
