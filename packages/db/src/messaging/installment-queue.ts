/**
 * طابور تنبيهات الأقساط (القرار 220): واحد لكل قسط ونوع، بحجز وكنس `order_receipts` نفسيهما. صف `sending` انقضت
 * مهلته يعني «ربما وصل»، فيُراجع ولا يُعاد.
 */
import { randomUUID } from "node:crypto";
import { MESSAGE_INTERRUPTED, MESSAGE_TOO_OLD, type InstallmentNotice } from "@masar/domain";
import type { Db } from "../client";
import type { Tx } from "../commerce/transaction";
import { messageSweepTimes, type MessageResult } from "./receipt-queue";

export interface InstallmentMessageKey {
  readonly orderId: string;
  readonly sequence: number;
  readonly kind: InstallmentNotice;
}

export interface InstallmentMessageClaim extends InstallmentMessageKey {
  /** يشمل هذه المحاولة. */
  readonly attempts: number;
  /** وقت طلب التنبيه: يتجدد حين يعيده موظف، ويبقى في إعادات المرسِل. */
  readonly createdAt: Date;
  readonly claimToken: string;
}

/** تنبيه واحد لكل قسط ونوع: الإدراج الثاني بلا أثر. */
export async function enqueueInstallmentMessage(
  tx: Tx,
  input: InstallmentMessageKey & { readonly clubId: string; readonly now: Date },
): Promise<void> {
  const { orderId, sequence, kind, clubId, now } = input;
  await tx.$executeRaw`
    INSERT INTO installment_messages
      (order_id, sequence, kind, club_id, next_attempt_at, created_at, updated_at)
    VALUES (${orderId}::uuid, ${sequence}, ${kind}, ${clubId}::uuid, ${now}, ${now}, ${now})
    ON CONFLICT (order_id, sequence, kind) DO NOTHING`;
}

/** يحجز أقدم تنبيه حان وقته، واحدًا في كل مرة. */
export async function claimInstallmentMessage(
  db: Db,
  now: Date,
): Promise<InstallmentMessageClaim | null> {
  const claimToken = randomUUID();
  const rows = await db.$queryRaw<
    {
      order_id: string;
      sequence: number;
      kind: InstallmentNotice;
      attempts: number;
      created_at: Date;
    }[]
  >`
    WITH due AS MATERIALIZED (
      SELECT m.order_id, m.sequence, m.kind FROM installment_messages m
      WHERE m.state = 'pending' AND m.next_attempt_at <= ${now}
      ORDER BY m.next_attempt_at, m.order_id, m.sequence, m.kind LIMIT 1 FOR UPDATE SKIP LOCKED)
    UPDATE installment_messages q SET state = 'sending', attempts = q.attempts + 1,
      attempted_at = ${now}, claim_token = ${claimToken}::uuid, updated_at = ${now}
    FROM due WHERE (q.order_id, q.sequence, q.kind) = (due.order_id, due.sequence, due.kind)
    RETURNING q.order_id::text, q.sequence, q.kind, q.attempts, q.created_at`;
  const row = rows[0];
  return row === undefined
    ? null
    : {
        orderId: row.order_id,
        sequence: row.sequence,
        kind: row.kind,
        attempts: row.attempts,
        createdAt: row.created_at,
        claimToken,
      };
}

const STATE_BY_DECISION = {
  sent: "sent",
  retry: "pending",
  review: "review",
  skipped: "skipped",
} as const;

/** false: الحجز انقضى ونُقل الصف إلى المراجعة، فلا يُكتب فوقه. */
export async function finishInstallmentMessage(
  db: Db,
  claim: InstallmentMessageClaim,
  { decision, status }: MessageResult,
  now: Date,
): Promise<boolean> {
  const updated = await db.$executeRaw`
    UPDATE installment_messages SET state = ${STATE_BY_DECISION[decision.kind]}, claim_token = NULL,
      next_attempt_at = ${decision.kind === "retry" ? decision.at : now},
      sent_at = ${decision.kind === "sent" ? now : null}, last_status = ${status},
      last_reason = ${decision.kind === "sent" ? null : decision.reason}, updated_at = ${now}
    WHERE order_id = ${claim.orderId}::uuid AND sequence = ${claim.sequence} AND kind = ${claim.kind}
      AND state = 'sending' AND claim_token = ${claim.claimToken}::uuid`;
  return updated === 1;
}

/**
 * الحجز المنقضي والقديم إلى المراجعة. يرجع عددها. رابط القسط وتنبيه التجميد لا يقدمان: عليهما تُعد المهل، والمرسِل
 * يتحقق أنهما ما زالا صحيحين قبل إرسالهما، فانقطاع البوابة أيامًا يؤخر المهلة ولا يُسقطها.
 */
export async function sweepInstallmentMessages(db: Db, now: Date): Promise<number> {
  const { stuck, stale } = messageSweepTimes(now);
  const interrupted = await db.$executeRaw`
    UPDATE installment_messages SET state = 'review', claim_token = NULL,
      last_reason = ${MESSAGE_INTERRUPTED}, updated_at = ${now}
    WHERE state = 'sending' AND attempted_at < ${stuck}`;
  const old = await db.$executeRaw`
    UPDATE installment_messages SET state = 'review', last_reason = ${MESSAGE_TOO_OLD},
      updated_at = ${now}
    WHERE state = 'pending' AND created_at < ${stale} AND kind NOT IN ('due', 'suspended')`;
  return interrupted + old;
}
