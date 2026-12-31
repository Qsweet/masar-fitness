/**
 * خطة التقسيط في نظام علاقات العملاء (القرار 220): حالها كاملًا مع كل تغيّر، لا الفرق وحده. المستقبِل يقارن بما عنده
 * و`asOf` يمنع حالًا أقدم من أن يكتب فوق أحدث، فالتكرار وتأخر حدث لا يضران.
 */
import { addDays, comparePlainDates, formatPlainDate } from "@masar/domain";
import type { Db } from "../client";
import { loadMembershipStandings } from "../commerce/membership-read";
import { Prisma } from "../generated/prisma/client";
import { findInstallmentPlan } from "../installments/read-plan";

/** أفعال التدقيق التي تغيّر المحصَّل أو الحال أو الموعد القادم. معرّف سطرها هو كيان الحدث. */
const CHANGE_ACTIONS = [
  "installment_paid",
  "installment_plan_suspended",
  "installment_plan_defaulted",
  "installment_plan_ended",
  "installment_plan_refunded",
  "installment_rescheduled",
];

export function installmentChanges(since: Date): Prisma.Sql {
  return Prisma.sql`
    SELECT a.club_id, 'installment.updated', a.id, a.created_at FROM installment_plans p
    JOIN audit_logs a ON a.entity_type = 'order' AND a.entity_id = p.order_id
    WHERE a.created_at >= ${since} AND a.action = ANY(${CHANGE_ACTIONS})`;
}

const LOST: readonly string[] = ["defaulted", "cancelled"];
const KEPT: readonly string[] = ["active", "frozen", "scheduled"];

/**
 * من فقد اشتراكه المقسَّط قد يبقى له اشتراك مدفوع كاملًا (أيام عادت إليه أو تجديد كان ينتظر): آخر أيامه، أو null.
 * الأيام العائدة مشتقة لا مكتوبة، فتُقرأ من `loadMembershipStandings` لا من الصفوف.
 */
async function paidCoverEnd(db: Db, orderId: string, now: Date): Promise<string | null> {
  const { customerId } = await db.order.findUniqueOrThrow({
    where: { id: orderId },
    select: { customerId: true },
  });
  const ends = (await loadMembershipStandings(db, customerId, now)).flatMap(({ standing }) =>
    KEPT.includes(standing.status) && standing.endsOn !== null ? [standing.endsOn] : [],
  );
  const last = ends.toSorted(comparePlainDates).at(-1);
  return last === undefined ? null : formatPlainDate(addDays(last, -1));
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
    ...(LOST.includes(plan.status) ? { coverEndsOn: await paidCoverEnd(db, orderId, now) } : {}),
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
