/**
 * سداد قسط (القرار 220): دفعة تحقق منها الخادم لدى المزوّد تُكتب على قسطها مرة واحدة، ثم تتقدم الخطة: تكتمل بآخر
 * قسط، ويعود المجمَّد حين لا يبقى قسط تجاوز سماحه. الأقفال: الطلب ثم العميل، كبقية التسويات.
 */
import {
  decideSettlement,
  DomainError,
  err,
  isPastGrace,
  money,
  ok,
  type PaymentReference,
  type Result,
  type VerifiedPayment,
} from "@masar/domain";
import type { Db } from "../client";
import { writeAudit, type AuditActor, type StaffAuditActor } from "../commerce/audit";
import { lockCustomer } from "../commerce/locks";
import { inTransaction, type Tx } from "../commerce/transaction";
import { enqueueInstallmentMessage } from "../messaging/installment-queue";
import { resumeMembership } from "./plan-membership";
import { loadPlanDay, lockPlan, type LockedPlan } from "./plan-day";

export interface MarkInstallmentPaidInput {
  readonly orderId: string;
  readonly sequence: number;
  readonly payment: VerifiedPayment;
  readonly actor: AuditActor | StaffAuditActor;
  readonly now: Date;
}

export interface PaidInstallment {
  readonly orderId: string;
  readonly sequence: number;
  readonly replayed: boolean;
}

function paidReference(row: {
  readonly paidProvider: string | null;
  readonly paidProviderPaymentId: string | null;
}): PaymentReference | null {
  const { paidProvider: provider, paidProviderPaymentId: providerPaymentId } = row;
  return provider === null || providerPaymentId === null ? null : { provider, providerPaymentId };
}

async function auditPayment(
  tx: Tx,
  plan: LockedPlan,
  { sequence, payment, actor, now }: MarkInstallmentPaidInput,
  rejected: DomainError | null,
): Promise<void> {
  const { provider, providerPaymentId, amountMinor, currency } = payment;
  const data = { sequence, provider, providerPaymentId, amountMinor, currency };
  await writeAudit(tx, {
    clubId: plan.clubId,
    entityType: "order",
    entityId: plan.orderId,
    action: rejected === null ? "installment_paid" : "payment_rejected",
    fromState: null,
    toState: null,
    actor,
    data: rejected === null ? data : { ...data, reason: rejected.reason },
    at: now,
  });
}

/** يكتمل بآخر قسط، أو يعود من التجميد إن لم يبقَ قسط متأخر. */
export async function advancePlan(tx: Tx, plan: LockedPlan, now: Date): Promise<void> {
  const { orderId } = plan;
  const day = await loadPlanDay(tx, plan, now);
  const late = day.unpaid.some((item) => isPastGrace(item, plan.graceDays, day.today));
  if (day.unpaid.length === 0) {
    await tx.installmentPlan.update({
      where: { orderId },
      data: { status: "completed", endedAt: now },
    });
  } else if (plan.status === "suspended" && !late) {
    await tx.installmentPlan.update({ where: { orderId }, data: { status: "active" } });
  }
  if (plan.status === "suspended" && !late) {
    await resumeMembership(tx, plan, now);
  }
}

export async function payInstallmentInTransaction(
  tx: Tx,
  input: MarkInstallmentPaidInput,
): Promise<Result<PaidInstallment, DomainError>> {
  const { orderId, sequence, payment, now } = input;
  const plan = await lockPlan(tx, orderId);
  const row = await tx.installment.findUnique({
    where: { orderId_sequence: { orderId, sequence } },
  });
  if (plan === null || row === null) {
    return err(new DomainError("not_found", "order.not_found"));
  }
  const open = plan.status === "active" || plan.status === "suspended";
  const decision = decideSettlement(
    {
      // الخطة القائمة وحدها تقبل قسطًا: ما وصل بعد انتهائها يُرفض ويفتح حادثة يراجعها موظف
      status: open ? "pending_payment" : "expired",
      total: money(row.amountMinor, plan.currency),
      paid: paidReference(row),
    },
    payment,
  );
  if (!decision.ok) {
    await auditPayment(tx, plan, input, decision.error);
    return decision;
  }
  if (decision.value === "replay") {
    return ok({ orderId, sequence, replayed: true });
  }
  await lockCustomer(tx, plan.customerId);
  await tx.installment.update({
    where: { orderId_sequence: { orderId, sequence } },
    data: {
      paidAt: now,
      paidProvider: payment.provider,
      paidProviderPaymentId: payment.providerPaymentId,
    },
  });
  await auditPayment(tx, plan, input, null);
  await advancePlan(tx, plan, now);
  await enqueueInstallmentMessage(tx, { ...plan, sequence, kind: "paid", now });
  return ok({ orderId, sequence, replayed: false });
}

/** يسجّل دفعة متحققًا منها على قسطها، مرة واحدة مهما تكرر النداء. */
export function markInstallmentPaid(
  db: Db,
  input: MarkInstallmentPaidInput,
): Promise<Result<PaidInstallment, DomainError>> {
  return inTransaction(db, (tx) => payInstallmentInTransaction(tx, input));
}
