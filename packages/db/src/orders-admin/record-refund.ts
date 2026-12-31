/**
 * تسجيل استرداد كلي أُعيد ماله سلفًا (القراران 180 و214): يلا ستارت، واشتراك النادي، وباقة الخدمة. لا يحرّك مالًا.
 * معاملة واحدة: قفل الطلب، ثم القرار في المجال، ثم صف `refunds` وحالة الطلب ووقته، وما سقط من حق العميل
 * (`refund-rights`)، وسطر التدقيق. الاسترداد الجزئي لا يُسقط شيئًا.
 */
import {
  decideRecordedRefund,
  DomainError,
  err,
  ok,
  type RecordedRefund,
  type Result,
} from "@masar/domain";
import type { Db } from "../client";
import { writeAudit, type StaffAuditActor } from "../commerce/audit";
import { inTransaction, type Tx } from "../commerce/transaction";
import { cancelRefundedPlan } from "../installments/write-plan";
import { retryOnDeadlock } from "../services/deadlock-retry";
import { lockOrderInClub, type LockedAdminOrder } from "./locks";
import { withdrawRights } from "./refund-rights";
import { mapOrdersAdminDbError } from "./sql-errors";

export const REFUND_RECORDED_ACTION = "order_refund_recorded";

export interface RecordFullRefundInput {
  readonly orderId: string;
  readonly clubId: string;
  /** المرجع والسبب يبقيان مع صف الاسترداد ولا يدخلان سجل التدقيق. */
  readonly refund: RecordedRefund;
  readonly actor: StaffAuditActor;
  readonly now: Date;
}

export interface RecordedOrderRefund {
  readonly orderId: string;
  /** ما سقط من مدة يلا ستارت؛ صفر لغيرها. */
  readonly removedMs: number;
  /** حجوزات خدمة قادمة أُلغيت. */
  readonly cancelledBookings: number;
}

async function remainingMinor(tx: Tx, order: LockedAdminOrder): Promise<number> {
  const { _sum: sum } = await tx.refund.aggregate({
    where: { orderId: order.id, status: { notIn: ["rejected", "failed"] } },
    _sum: { amountMinor: true },
  });
  // ما حُصّل من الأقساط بعد الدفعة الأولى (القرار 220)
  const { _sum: installments } = await tx.installment.aggregate({
    where: { orderId: order.id, paidAt: { not: null } },
    _sum: { amountMinor: true },
  });
  return order.due_minor + (installments.amountMinor ?? 0) - (sum.amountMinor ?? 0);
}

/** قسط يُدفع الآن عند المزوّد (القرار 220): استرداد قبل حسمه يُسقط مالًا يصل بعده. */
async function hasLiveInstallment(tx: Tx, orderId: string): Promise<boolean> {
  const rows = await tx.$queryRaw<{ live: boolean }[]>`
    SELECT EXISTS (SELECT 1 FROM payment_attempts a
      WHERE a.order_id = ${orderId}::uuid AND a.installment_sequence IS NOT NULL
        AND payment_attempt_is_live(a.status, a.settled_at)) AS live`;
  return rows[0]?.live === true;
}

async function writeRefund(
  tx: Tx,
  order: LockedAdminOrder,
  amountMinor: number,
  { now, refund }: RecordFullRefundInput,
): Promise<void> {
  await tx.refund.create({
    data: {
      clubId: order.club_id,
      orderId: order.id,
      amountMinor,
      status: "completed",
      reason: refund.reason,
      provider: order.paid_provider,
      providerRefundId: refund.reference,
      requestedAt: now,
      decidedAt: now,
      completedAt: now,
    },
  });
  await tx.order.update({
    where: { id: order.id },
    data: { status: "refunded", refundedAt: now },
  });
}

async function recordInTransaction(
  tx: Tx,
  input: RecordFullRefundInput,
): Promise<Result<RecordedOrderRefund, DomainError>> {
  const { now, orderId, actor } = input;
  const order = await lockOrderInClub(tx, orderId, input.clubId);
  if (order === undefined) {
    return err(new DomainError("not_found", "order.not_found"));
  }
  if (await hasLiveInstallment(tx, orderId)) {
    return err(new DomainError("conflict", "order.refund_blocked_by_live_installment"));
  }
  const item = await tx.orderItem.findFirst({ where: { orderId, position: 0 } });
  const remaining = await remainingMinor(tx, order);
  const kind = decideRecordedRefund({
    kind: item?.kind ?? null,
    status: order.status,
    remainingMinor: remaining,
  });
  if (!kind.ok) return kind;
  const target = { orderId, clubId: input.clubId, actor, now };
  const { data, ...withdrawn } = await withdrawRights(tx, kind.value, target, () =>
    writeRefund(tx, order, remaining, input),
  );
  await cancelRefundedPlan(tx, orderId, now);
  await writeAudit(tx, {
    clubId: order.club_id,
    entityType: "order",
    entityId: orderId,
    action: REFUND_RECORDED_ACTION,
    fromState: order.status,
    toState: "refunded",
    actor,
    data,
    at: now,
  });
  return ok({ orderId, ...withdrawn });
}

/** يسجّل الاسترداد مرة واحدة: المتزامن الثاني ينتظر قفل الطلب ثم يُرفض بأنه مسجَّل. */
export async function recordFullRefund(
  db: Db,
  input: RecordFullRefundInput,
): Promise<Result<RecordedOrderRefund, DomainError>> {
  try {
    // حجز موعد يجري الآن قد تتشابك أقفاله مع إلغاء المواعيد (القرار 207)
    return await retryOnDeadlock(db, () =>
      inTransaction(db, (tx) => recordInTransaction(tx, input)),
    );
  } catch (error) {
    const mapped = mapOrdersAdminDbError(error);
    if (mapped !== undefined) return err(mapped);
    throw error;
  }
}
