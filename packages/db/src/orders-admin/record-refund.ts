/**
 * تسجيل استرداد كلي لطلب يلا ستارت أُعيد ماله عند المزوّد سلفًا (القرار 180). لا يحرّك مالًا. معاملة واحدة: قفل
 * الطلب ثم الحساب، ثم القرار في المجال، ثم صف `refunds` وحالة الطلب ووقته، ثم ما سقط من مدته.
 *
 * يسقط من وصول العميل غير المستهلك من مدة هذا الطلب وحده لحظة التسجيل. الاسترداد الجزئي لا يُسقط شيئًا.
 */
import {
  decideRecordedRefund,
  DomainError,
  err,
  ok,
  remainingDigitalMs,
  unusedDigitalMs,
  type RecordedRefund,
  type Result,
} from "@masar/domain";
import type { Db } from "../client";
import { writeAudit, type StaffAuditActor } from "../commerce/audit";
import { lockDigitalAccount, readDigitalAccount } from "../commerce/digital-account";
import { settleFreeze } from "../commerce/digital-renewal";
import { inTransaction, type Tx } from "../commerce/transaction";
import { lockOrderInClub, type LockedAdminOrder } from "./locks";
import { mapOrdersAdminDbError } from "./sql-errors";

const MS_PER_DAY = 86_400_000;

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
  readonly removedMs: number;
}

async function remainingMinor(tx: Tx, order: LockedAdminOrder): Promise<number> {
  const { _sum: sum } = await tx.refund.aggregate({
    where: { orderId: order.id, status: { notIn: ["rejected", "failed"] } },
    _sum: { amountMinor: true },
  });
  return order.total_minor - (sum.amountMinor ?? 0);
}

async function writeRefund(tx: Tx, order: LockedAdminOrder, input: RecordFullRefundInput) {
  const { now, refund } = input;
  await tx.refund.create({
    data: {
      clubId: order.club_id,
      orderId: order.id,
      amountMinor: await remainingMinor(tx, order),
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

/** يُسقط من نهاية الحساب ما لم يُستهلك من مدة الطلب. الحساب مقفول. */
async function cutPeriod(tx: Tx, orderId: string, accountId: string, now: Date): Promise<number> {
  await settleFreeze(tx, accountId, now, false);
  const { grantedAt, expiresAt, freeze, periods } = await readDigitalAccount(tx, accountId);
  if (grantedAt === null || expiresAt === null) {
    throw new DomainError("invariant", "refund.not_granted");
  }
  const remaining = remainingDigitalMs({ expiresAt, freeze }, now);
  // القاعدة تشترط نهاية بعد البداية، ولو سُجل الاسترداد لحظة الدفع
  const most = expiresAt.getTime() - grantedAt.getTime() - 1;
  const removedMs = Math.min(unusedDigitalMs(periods, orderId, remaining, now), most);
  // الترتيب لازم: محفّز الاشتراك لا يقبل النهاية الجديدة إلا بعد أن يرى ما سقط
  await tx.digitalPeriodRefund.create({
    data: { orderId, accountOrderId: accountId, removedMs, refundedAt: now },
  });
  await tx.digitalEnrollment.update({
    where: { orderId: accountId },
    data: { expiresAt: new Date(expiresAt.getTime() - removedMs) },
  });
  return removedMs;
}

async function recordInTransaction(
  tx: Tx,
  input: RecordFullRefundInput,
): Promise<Result<RecordedOrderRefund, DomainError>> {
  const { now, orderId } = input;
  const order = await lockOrderInClub(tx, orderId, input.clubId);
  if (order === undefined) {
    return err(new DomainError("not_found", "order.not_found"));
  }
  const item = await tx.orderItem.findFirst({ where: { orderId, position: 0 } });
  const decision = decideRecordedRefund({
    kind: item?.kind ?? null,
    status: order.status,
    remainingMinor: await remainingMinor(tx, order),
  });
  if (!decision.ok) return decision;
  const accountId = await lockDigitalAccount(tx, orderId);
  await writeRefund(tx, order, input);
  const removedMs = await cutPeriod(tx, orderId, accountId, now);
  await writeAudit(tx, {
    clubId: order.club_id,
    entityType: "order",
    entityId: orderId,
    action: REFUND_RECORDED_ACTION,
    fromState: order.status,
    toState: "refunded",
    actor: input.actor,
    data: { accountOrderId: accountId, removedDays: Math.ceil(removedMs / MS_PER_DAY) },
    at: now,
  });
  return ok({ orderId, removedMs });
}

/** يسجّل الاسترداد مرة واحدة: المتزامن الثاني ينتظر قفل الطلب ثم يُرفض بأنه مسجَّل. */
export async function recordFullRefund(
  db: Db,
  input: RecordFullRefundInput,
): Promise<Result<RecordedOrderRefund, DomainError>> {
  try {
    return await inTransaction(db, (tx) => recordInTransaction(tx, input));
  } catch (error) {
    const mapped = mapOrdersAdminDbError(error);
    if (mapped !== undefined) return err(mapped);
    throw error;
  }
}
