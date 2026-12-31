/**
 * خطة واحدة قائمة لكل عميل (القرار 220). تُفحص مرتين: عند إنشاء الطلب، وقبل كل طريق يحصّل دفعته الأولى، لأن طلبين
 * معلّقين قد يُنشآن قبل دفع أي منهما. لا تُفحص في التسوية: مال وصل يُسجَّل ولا يُرفض.
 */
import { DomainError } from "@masar/domain";
import type { InstallmentPlanStatus } from "../generated/prisma/client";
import { lockCustomer } from "../commerce/locks";
import type { Tx } from "../commerce/transaction";

/** المتعثرة تحجب خطة جديدة حتى يراجعها مدير. */
export const BLOCKING_PLANS: readonly InstallmentPlanStatus[] = [
  "active",
  "suspended",
  "defaulted",
];

/** هل للعميل خطة قائمة أو متعثرة؟ العميل مقفول. */
export async function hasBlockingPlan(tx: Tx, customerId: string): Promise<boolean> {
  const plan = await tx.installmentPlan.findFirst({
    where: { customerId, status: { in: [...BLOCKING_PLANS] } },
    select: { orderId: true },
  });
  return plan !== null;
}

/** دفعة أولى لطلب مقسَّط آخر تُحصَّل الآن عند المزوّد. */
async function hasLiveFirstPayment(tx: Tx, customerId: string, orderId: string): Promise<boolean> {
  const rows = await tx.$queryRaw<{ live: boolean }[]>`
    SELECT EXISTS (
      SELECT 1 FROM orders o JOIN payment_attempts a ON a.order_id = o.id
      WHERE o.customer_id = ${customerId}::uuid AND o.id <> ${orderId}::uuid
        AND o.first_payment_minor IS NOT NULL AND payment_attempt_is_live(a.status, a.settled_at)
    ) AS live`;
  return rows[0]?.live === true;
}

/**
 * سبب منع تحصيل الدفعة الأولى لهذا الطلب، أو null (ومنه كل طلب غير مقسَّط). الطلب مقفول، ثم يُقفل العميل: ترتيب
 * `markOrderPaid` نفسه.
 */
export async function secondPlanBlock(tx: Tx, orderId: string): Promise<DomainError | null> {
  const order = await tx.order.findUniqueOrThrow({
    where: { id: orderId },
    select: { customerId: true, firstPaymentMinor: true },
  });
  if (order.firstPaymentMinor === null) {
    return null;
  }
  await lockCustomer(tx, order.customerId);
  const blocked =
    (await hasBlockingPlan(tx, order.customerId)) ||
    (await hasLiveFirstPayment(tx, order.customerId, orderId));
  return blocked ? new DomainError("conflict", "installments.open_plan") : null;
}

/** أقدم قسط لم يُسدد من خطة قائمة، أو null: لا خطة، أو سُدد كله، أو انتهت. */
export async function nextUnpaidInstallment(
  tx: Tx,
  orderId: string,
): Promise<{ readonly sequence: number; readonly amountMinor: number } | null> {
  return tx.installment.findFirst({
    where: { orderId, paidAt: null, plan: { status: { in: ["active", "suspended"] } } },
    orderBy: { sequence: "asc" },
    select: { sequence: true, amountMinor: true },
  });
}
