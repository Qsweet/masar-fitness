/**
 * خطة التقسيط في نظام علاقات العملاء (القرار 220): حالها كاملًا مع كل تغيّر، لا الفرق وحده. المستقبِل يقارن بما عنده
 * و`asOf` يمنع حالًا أقدم من أن يكتب فوق أحدث، فالتكرار وتأخر حدث لا يضران.
 */
import type { Db } from "../client";
import { Prisma } from "../generated/prisma/client";
import { findInstallmentPlan } from "../installments/read-plan";
import { formatPlainDate } from "@masar/domain";

/** أفعال التدقيق التي تغيّر المحصَّل أو الحال أو الموعد القادم. معرّف سطرها هو كيان الحدث. */
const CHANGE_ACTIONS = [
  "installment_paid",
  "installment_plan_suspended",
  "installment_plan_defaulted",
  "installment_plan_ended",
  "installment_rescheduled",
];

export function installmentChanges(since: Date): Prisma.Sql {
  return Prisma.sql`
    SELECT a.club_id, 'installment.updated', a.id, a.created_at FROM installment_plans p
    JOIN audit_logs a ON a.entity_type = 'order' AND a.entity_id = p.order_id
    WHERE a.created_at >= ${since} AND a.action = ANY(${CHANGE_ACTIONS})`;
}

/** null: الطلب غير مقسَّط أو لم تُدفع دفعته الأولى. */
export async function installmentSnapshot(db: Db, orderId: string, now: Date) {
  const plan = await findInstallmentPlan(db, orderId);
  if (plan === null || plan.status === "pending") {
    return null;
  }
  const sum = (items: typeof plan.installments) =>
    items.reduce((total, { amount }) => total + amount.amountMinor, plan.firstPayment.amountMinor);
  const paid = plan.installments.filter((item) => item.paid);
  const next = plan.installments.find((item) => !item.paid);
  const dueOn = next?.dueOn ?? null;
  return {
    status: plan.status,
    frequency: plan.frequency,
    totalMinor: sum(plan.installments),
    collectedMinor: sum(paid),
    /** الأقساط بعد الدفعة الأولى. */
    parts: plan.installments.length,
    paidParts: paid.length,
    nextDueOn: dueOn === null ? null : formatPlainDate(dueOn),
    nextAmountMinor: next?.amount.amountMinor ?? null,
    asOf: now.getTime(),
  };
}

/** `auditId`: سطر التدقيق الذي أدخل الحدث. */
export async function installmentPayload(db: Db, auditId: string, now: Date) {
  const change = await db.auditLog.findUnique({
    where: { id: auditId },
    select: { entityId: true },
  });
  const orderId = change?.entityId;
  if (orderId === undefined) {
    return null;
  }
  const order = await db.order.findUnique({
    where: { id: orderId },
    select: { reference: true },
  });
  const installments = await installmentSnapshot(db, orderId, now);
  return order === null || installments === null
    ? null
    : { orderId, reference: order.reference, installments };
}
