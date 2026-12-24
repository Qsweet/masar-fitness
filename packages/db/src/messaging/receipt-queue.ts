/**
 * طابور إيصالات الدفع (القرار 148، ENG-040، EA-106): صف لكل طلب يصير مدفوعًا، يُدرج في معاملة التسوية.
 * الحجز يُعتمد **قبل** الاتصال بالبوابة: صف `sending` انقضت مهلته يعني «ربما وصل»، فيُراجع ولا يُعاد.
 * صف واحد لكل حجز، فتوقف العملية يترك رسالة غامضة واحدة لا دفعة كاملة.
 */
import { randomUUID } from "node:crypto";
import {
  MESSAGE_INTERRUPTED,
  MESSAGE_MAX_AGE_HOURS,
  MESSAGE_TOO_OLD,
  type MessageDecision,
} from "@masar/domain";
import type { Db } from "../client";
import { writeAudit } from "../commerce/audit";
import type { Tx } from "../commerce/transaction";

const MS_PER_HOUR = 3_600_000;
/** أطول بكثير من أطول مهلة اتصال (10 ثوانٍ): صف بقي `sending` بعدها توقفت عمليته. */
export const MESSAGE_LEASE_MS = 120_000;
export const RECEIPT_SENT_ACTION = "order.receipt_sent";

export interface ReceiptClaim {
  readonly orderId: string;
  readonly clubId: string;
  /** يشمل هذه المحاولة. */
  readonly attempts: number;
  readonly claimToken: string;
}

/** ما يُكتب على الصف: قرار المجال، أو `skipped` لطلب لم يعد يستحق رسالة. */
export type MessageResult =
  | { readonly decision: MessageDecision; readonly status: number | null }
  | {
      readonly decision: { readonly kind: "skipped"; readonly reason: string };
      readonly status: null;
    };

export function messageSweepTimes(now: Date): { readonly stuck: Date; readonly stale: Date } {
  return {
    stuck: new Date(now.getTime() - MESSAGE_LEASE_MS),
    stale: new Date(now.getTime() - MESSAGE_MAX_AGE_HOURS * MS_PER_HOUR),
  };
}

export async function enqueueOrderReceipt(
  tx: Tx,
  input: { readonly orderId: string; readonly clubId: string; readonly now: Date },
): Promise<void> {
  const { orderId, clubId, now } = input;
  await tx.$executeRaw`
    INSERT INTO order_receipts (order_id, club_id, next_attempt_at, created_at, updated_at)
    VALUES (${orderId}::uuid, ${clubId}::uuid, ${now}, ${now}, ${now})
    ON CONFLICT (order_id) DO NOTHING`;
}

/**
 * يحجز إيصالًا واحدًا حان وقته: لطلب بعينه، أو الأقدم. null: لا شيء، أو أخذه غيرنا. ما سجّلته صورة
 * أقدم مرسَلًا في التدقيق (بعد تراجع ثم تقدّم) لا يُحجز. الاختيار في CTE مُجسَّد يجري مرة واحدة: داخل `IN` قد
 * يعيده المخطِّط لكل صف فيحجز أكثر من واحد، وما زاد لا يعود للمستدعي فلا يُرسل وينتهي في المراجعة (ENG-093).
 */
export async function claimOrderReceipt(
  db: Db,
  now: Date,
  orderId: string | null = null,
): Promise<ReceiptClaim | null> {
  const token = randomUUID();
  const rows = await db.$queryRaw<{ order_id: string; club_id: string; attempts: number }[]>`
    WITH due AS MATERIALIZED (
      SELECT r.order_id FROM order_receipts r
      WHERE r.state = 'pending' AND r.next_attempt_at <= ${now}
        AND (${orderId}::uuid IS NULL OR r.order_id = ${orderId}::uuid)
        AND NOT EXISTS (SELECT 1 FROM audit_logs a WHERE a.entity_type = 'order'
          AND a.entity_id = r.order_id AND a.action = ${RECEIPT_SENT_ACTION})
      ORDER BY r.next_attempt_at, r.order_id LIMIT 1 FOR UPDATE OF r SKIP LOCKED)
    UPDATE order_receipts q SET state = 'sending', attempts = q.attempts + 1, attempted_at = ${now},
      claim_token = ${token}::uuid, updated_at = ${now}
    FROM due WHERE q.order_id = due.order_id
    RETURNING q.order_id::text, q.club_id::text, q.attempts`;
  const row = rows[0];
  return row === undefined
    ? null
    : { orderId: row.order_id, clubId: row.club_id, attempts: row.attempts, claimToken: token };
}

const STATE_BY_DECISION = {
  sent: "sent",
  retry: "pending",
  review: "review",
  skipped: "skipped",
} as const;

/**
 * يكتب النتيجة برمز الحجز نفسه، وسطر التدقيق معها في معاملة واحدة. false: الحجز انقضى ونُقل الصف إلى
 * المراجعة، فلا يُكتب فوقه.
 */
export async function finishOrderReceipt(
  db: Db,
  claim: ReceiptClaim,
  result: MessageResult,
  audit: { readonly channel: string; readonly reference: string } | null,
  now: Date,
): Promise<boolean> {
  const { decision, status } = result;
  return db.$transaction(async (tx) => {
    const updated = await tx.$executeRaw`
      UPDATE order_receipts SET state = ${STATE_BY_DECISION[decision.kind]}, claim_token = NULL,
        next_attempt_at = ${decision.kind === "retry" ? decision.at : now},
        sent_at = ${decision.kind === "sent" ? now : null}, last_status = ${status},
        last_reason = ${decision.kind === "sent" ? null : decision.reason}, updated_at = ${now}
      WHERE order_id = ${claim.orderId}::uuid AND state = 'sending'
        AND claim_token = ${claim.claimToken}::uuid`;
    if (updated !== 1) {
      return false;
    }
    if (decision.kind === "sent" && audit !== null) {
      await writeAudit(tx, {
        clubId: claim.clubId,
        entityType: "order",
        entityId: claim.orderId,
        action: RECEIPT_SENT_ACTION,
        fromState: null,
        toState: null,
        // الفاعل `system` والمصدر في البيانات: يقبله قيد `audit_logs_actor_known` في كل الإصدارات
        actor: "system",
        data: { source: "messaging", ...audit },
        at: now,
      });
    }
    return true;
  });
}

/**
 * كنس قبل كل دورة: ما أرسلته صورة أقدم يُغلق، والحجز المنقضي والقديم يذهبان إلى المراجعة. يرجع عدد ما
 * انتقل إلى المراجعة.
 */
export async function sweepOrderReceipts(db: Db, now: Date): Promise<number> {
  const { stuck, stale } = messageSweepTimes(now);
  await db.$executeRaw`
    UPDATE order_receipts r SET state = 'sent', sent_at = a.created_at, updated_at = ${now}
    FROM audit_logs a
    WHERE r.state = 'pending' AND a.entity_type = 'order' AND a.entity_id = r.order_id
      AND a.action = ${RECEIPT_SENT_ACTION}`;
  const interrupted = await db.$executeRaw`
    UPDATE order_receipts SET state = 'review', claim_token = NULL,
      last_reason = ${MESSAGE_INTERRUPTED}, updated_at = ${now}
    WHERE state = 'sending' AND attempted_at < ${stuck}`;
  const old = await db.$executeRaw`
    UPDATE order_receipts SET state = 'review', last_reason = ${MESSAGE_TOO_OLD}, updated_at = ${now}
    WHERE state = 'pending' AND created_at < ${stale}`;
  return interrupted + old;
}
