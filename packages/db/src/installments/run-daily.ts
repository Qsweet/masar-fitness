/**
 * الدورة اليومية لخطط التقسيط (القرار 220): لكل خطة قائمة معاملتها، فعطل واحدة لا يوقف غيرها. عديمة الأثر عند
 * التكرار: التنبيه بمفتاحه، والانتقال من حالته. لا اتصال خارجي هنا؛ الرسائل يرسلها طابورها.
 */
import { installmentPlanStep } from "@masar/domain";
import type { Db } from "../client";
import { writeAudit } from "../commerce/audit";
import { lockCustomer } from "../commerce/locks";
import type { Tx } from "../commerce/transaction";
import { enqueueInstallmentMessage } from "../messaging/installment-queue";
import { loadPlanDay, lockPlan, type LockedPlan } from "./plan-day";
import { forfeitMembership, suspendMembership } from "./plan-membership";

export interface InstallmentRunSummary {
  readonly checked: number;
  readonly suspended: number;
  readonly defaulted: number;
  readonly failed: number;
}

type Transition = "suspend" | "default";

/** دفعة لقسط هذه الخطة تجري الآن عند المزوّد: لا تُجمَّد ولا تُفقد قبل أن تُحسم. */
async function hasLivePayment(tx: Tx, orderId: string): Promise<boolean> {
  const rows = await tx.$queryRaw<{ live: boolean }[]>`
    SELECT EXISTS (SELECT 1 FROM payment_attempts a
      WHERE a.order_id = ${orderId}::uuid AND payment_attempt_is_live(a.status, a.settled_at)) AS live`;
  return rows[0]?.live === true;
}

async function applyTransition(
  tx: Tx,
  plan: LockedPlan,
  transition: Transition,
  now: Date,
): Promise<void> {
  const { orderId, clubId } = plan;
  const suspends = transition === "suspend";
  await tx.installmentPlan.update({
    where: { orderId },
    data: suspends
      ? { status: "suspended", suspendedAt: now }
      : { status: "defaulted", endedAt: now },
  });
  await writeAudit(tx, {
    clubId,
    entityType: "order",
    entityId: orderId,
    action: suspends ? "installment_plan_suspended" : "installment_plan_defaulted",
    fromState: null,
    toState: null,
    actor: "system",
    data: { previous: plan.status },
    at: now,
  });
  await (suspends ? suspendMembership(tx, plan, now) : forfeitMembership(tx, plan, now));
}

async function runPlan(tx: Tx, orderId: string, now: Date): Promise<Transition | null> {
  const plan = await lockPlan(tx, orderId);
  if (plan === null || (plan.status !== "active" && plan.status !== "suspended")) {
    return null;
  }
  const { transition, notices } = installmentPlanStep(await loadPlanDay(tx, plan, now));
  if (transition !== null) {
    if (await hasLivePayment(tx, orderId)) {
      return null;
    }
    await lockCustomer(tx, plan.customerId);
    await applyTransition(tx, plan, transition, now);
  }
  for (const notice of notices) {
    await enqueueInstallmentMessage(tx, { ...plan, ...notice, now });
  }
  return transition;
}

/** `onError` يستقبل معرّف الطلب والخطأ ليُسجَّل، وتستمر الدورة. */
export async function runInstallmentPlans(
  db: Db,
  now: Date,
  onError: (orderId: string, error: unknown) => void,
): Promise<InstallmentRunSummary> {
  const plans = await db.installmentPlan.findMany({
    where: { status: { in: ["active", "suspended"] } },
    orderBy: { orderId: "asc" },
    select: { orderId: true },
  });
  const counts = { suspended: 0, defaulted: 0, failed: 0 };
  for (const { orderId } of plans) {
    try {
      const transition = await db.$transaction((tx) => runPlan(tx, orderId, now));
      if (transition !== null) {
        counts[transition === "suspend" ? "suspended" : "defaulted"] += 1;
      }
    } catch (error) {
      counts.failed += 1;
      onError(orderId, error);
    }
  }
  return { checked: plans.length, ...counts };
}
