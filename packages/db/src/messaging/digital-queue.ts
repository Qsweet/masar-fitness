/**
 * طابور تسليم يلا ستارت (`digital_delivery`، EA-047، القرار 148): حالات الإيصال نفسها، عدا أن المنتهي
 * اسمه `received`. الأهداف غير المضبوطة لا تُحجز ولا تحجب غيرها.
 */
import { randomUUID } from "node:crypto";
import { MESSAGE_INTERRUPTED, MESSAGE_TOO_OLD } from "@masar/domain";
import type { Db } from "../client";
import { messageSweepTimes, type MessageResult } from "./receipt-queue";

export const DIGITAL_DELIVERY_TARGETS = ["activation", "nadaro", "daftra"] as const;
export type DigitalDeliveryTarget = (typeof DIGITAL_DELIVERY_TARGETS)[number];

export interface DigitalDeliveryClaim {
  readonly orderId: string;
  readonly target: DigitalDeliveryTarget;
  /** يشمل هذه المحاولة. */
  readonly attempts: number;
  readonly claimToken: string;
}

interface ClaimRow {
  readonly order_id: string;
  readonly target: string;
  readonly attempts: number;
}

/**
 * يحجز صفًا واحدًا حان وقته من الأهداف المضبوطة وحدها، الأقدم أولًا. الاختيار في CTE مُجسَّد يجري مرة واحدة،
 * للسبب نفسه في `claimOrderReceipt` (ENG-093).
 */
export async function claimDigitalDelivery(
  db: Db,
  targets: readonly DigitalDeliveryTarget[],
  now: Date,
): Promise<DigitalDeliveryClaim | null> {
  const claimToken = randomUUID();
  const rows = await db.$queryRaw<ClaimRow[]>`
    WITH due AS MATERIALIZED (
      SELECT order_id, target FROM digital_delivery
      WHERE state = 'pending' AND next_attempt_at <= ${now} AND target = ANY(${[...targets]}::text[])
      ORDER BY next_attempt_at, updated_at, order_id LIMIT 1 FOR UPDATE SKIP LOCKED)
    UPDATE digital_delivery d SET state = 'sending', attempts = d.attempts + 1,
      attempted_at = ${now}, claim_token = ${claimToken}::uuid, updated_at = ${now}
    FROM due WHERE d.order_id = due.order_id AND d.target = due.target
    RETURNING d.order_id::text, d.target, d.attempts`;
  const row = rows[0];
  const target = DIGITAL_DELIVERY_TARGETS.find((known) => known === row?.target);
  return row === undefined || target === undefined
    ? null
    : { orderId: row.order_id, target, attempts: row.attempts, claimToken };
}

const STATE_BY_DECISION = {
  sent: "received",
  retry: "pending",
  review: "review",
  skipped: "skipped",
} as const;

/** يكتب النتيجة برمز الحجز نفسه. false: الحجز انقضى ونُقل الصف إلى المراجعة. */
export async function finishDigitalDelivery(
  db: Db,
  claim: DigitalDeliveryClaim,
  result: MessageResult,
  externalRef: string,
  now: Date,
): Promise<boolean> {
  const { decision, status } = result;
  const updated = await db.$executeRaw`
    UPDATE digital_delivery SET state = ${STATE_BY_DECISION[decision.kind]}, claim_token = NULL,
      next_attempt_at = ${decision.kind === "retry" ? decision.at : now},
      external_ref = ${decision.kind === "sent" ? externalRef : null}, last_status = ${status},
      last_reason = ${decision.kind === "sent" ? null : decision.reason}, updated_at = ${now}
    WHERE order_id = ${claim.orderId}::uuid AND target = ${claim.target} AND state = 'sending'
      AND claim_token = ${claim.claimToken}::uuid`;
  return updated === 1;
}

/**
 * الحجز المنقضي (ومنه ما تركه العامل القديم بلا وقت محاولة) إلى المراجعة، ومعه كل هدف لاشتراك أقدم من
 * أقصى العمر، ومنه نادارو ودفترة ولو لم يُضبطا: ضبط مفتاح لاحقًا لا يدفع التاريخ كله. إعادته قرار يدوي.
 */
export async function sweepDigitalDeliveries(db: Db, now: Date): Promise<number> {
  const { stuck, stale } = messageSweepTimes(now);
  const interrupted = await db.$executeRaw`
    UPDATE digital_delivery SET state = 'review', claim_token = NULL,
      last_reason = ${MESSAGE_INTERRUPTED}, updated_at = ${now}
    WHERE state = 'sending' AND COALESCE(attempted_at, updated_at) < ${stuck}`;
  const old = await db.$executeRaw`
    UPDATE digital_delivery d SET state = 'review', last_reason = ${MESSAGE_TOO_OLD},
      updated_at = ${now}
    FROM digital_enrollments e
    WHERE d.state = 'pending' AND e.order_id = d.order_id
      AND e.granted_at < ${stale}`;
  return interrupted + old;
}
