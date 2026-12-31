/**
 * ما يفعله الموظف بخطة قائمة (القرار 220، الدفعة 4): موعد جديد، وإنهاء، وإعادة إرسال رسالة لم تصل. كل فعل بقفل
 * الطلب ثم الخطة ثم العميل، وبسطر تدقيق باسم فاعله، ولا يجري والعميل يدفع الآن.
 */
import {
  DomainError,
  err,
  formatPlainDate,
  ok,
  rescheduleInstallments,
  type InstallmentNotice,
  type RescheduleRequest,
  type Result,
} from "@masar/domain";
import type { Db } from "../client";
import type { Prisma } from "../generated/prisma/client";
import { writeAudit, type AuditEntry, type StaffAuditActor } from "../commerce/audit";
import { lockCustomer } from "../commerce/locks";
import { inTransaction, type Tx } from "../commerce/transaction";
import { advancePlan } from "./pay-installment";
import { hasLivePayment, loadPlanDay, lockPlan, type LockedPlan } from "./plan-day";
import { forfeitMembership } from "./plan-membership";

export interface DeskTarget {
  readonly orderId: string;
  readonly clubId: string;
  readonly actor: StaffAuditActor;
  readonly now: Date;
}

/** أسباب إنهاء الخطة من اللوحة. */
export const PLAN_END_REASONS = ["customer_request", "not_paying", "entered_by_mistake"] as const;
export type PlanEndReason = (typeof PLAN_END_REASONS)[number];

type DeskResult = Result<{ readonly orderId: string }, DomainError>;

/** الخطة القائمة لهذا النادي مقفولة وبلا دفعة جارية، والعميل مقفول. */
export async function openPlan(
  tx: Tx,
  { orderId, clubId }: Pick<DeskTarget, "orderId" | "clubId">,
): Promise<Result<LockedPlan, DomainError>> {
  const plan = await lockPlan(tx, orderId);
  if (plan?.clubId !== clubId) {
    return err(new DomainError("not_found", "order.not_found"));
  }
  if (plan.status !== "active" && plan.status !== "suspended") {
    return err(new DomainError("conflict", "installments.plan_closed"));
  }
  if (await hasLivePayment(tx, orderId)) {
    return err(new DomainError("conflict", "installments.payment_in_progress"));
  }
  await lockCustomer(tx, plan.customerId);
  return ok(plan);
}

function auditDesk(
  tx: Tx,
  { orderId, clubId, actor, now }: DeskTarget,
  action: string,
  data: AuditEntry["data"],
): Promise<void> {
  return writeAudit(tx, {
    ...{ clubId, entityType: "order", entityId: orderId, action, actor, data, at: now },
    ...{ fromState: null, toState: null },
  });
}

/** رسائل الموعد السابق تُطوى: للموعد الجديد رابطه ومهلته. رسالة تُرسل الآن تمنع التغيير حتى تُحسم. */
async function clearNotices(tx: Tx, orderId: string, sequences: number[]): Promise<boolean> {
  // القفل قبل القراءة: المرسِل لا يقفل الطلب، فقد يأخذ الرسالة بين العدّ والحذف
  const rows = await tx.$queryRaw<{ readonly state: string }[]>`
    SELECT state::text AS state FROM installment_messages
    WHERE order_id = ${orderId}::uuid AND sequence = ANY(${sequences}::int[]) FOR UPDATE`;
  if (rows.some(({ state }) => state === "sending")) {
    return false;
  }
  await tx.installmentMessage.deleteMany({ where: { orderId, sequence: { in: sequences } } });
  return true;
}

async function reschedule(tx: Tx, input: DeskTarget & RescheduleRequest): Promise<DeskResult> {
  const { orderId, now } = input;
  const plan = await openPlan(tx, input);
  if (!plan.ok) return plan;
  const day = await loadPlanDay(tx, plan.value, now);
  const moved = rescheduleInstallments(day, input);
  if (!moved.ok) return moved;
  const sequences = moved.value.map(({ sequence }) => sequence);
  if (!(await clearNotices(tx, orderId, sequences))) {
    return err(new DomainError("conflict", "installments.message_in_progress"));
  }
  for (const { sequence, dueOn } of moved.value) {
    await tx.installment.update({
      where: { orderId_sequence: { orderId, sequence } },
      data: { dueOn: new Date(`${formatPlainDate(dueOn)}T00:00:00.000Z`) },
    });
  }
  const before = day.unpaid[0];
  await auditDesk(tx, input, "installment_rescheduled", {
    sequence: input.sequence,
    dueOnBefore: before === undefined ? null : formatPlainDate(before.dueOn),
    dueOnAfter: formatPlainDate(input.dueOn),
    movedCount: moved.value.length,
  });
  await advancePlan(tx, plan.value, now);
  return ok({ orderId });
}

/** موعد جديد لأقدم قسط غير مسدد، وحده أو مع ما بعده. المجمَّد يعود حين لا يبقى عليه متأخر. */
export function rescheduleInstallment(
  db: Db,
  input: DeskTarget & RescheduleRequest,
): Promise<DeskResult> {
  return inTransaction(db, (tx) => reschedule(tx, input));
}

/** ينهي الخطة واشتراكها. لا يمس مالًا: ما يُعاد يُسجَّل من صفحة الطلب. */
export function endInstallmentPlan(
  db: Db,
  input: DeskTarget & { readonly reason: PlanEndReason },
): Promise<DeskResult> {
  return inTransaction(db, async (tx) => {
    const { orderId, now, reason, actor } = input;
    const plan = await openPlan(tx, input);
    if (!plan.ok) return plan;
    await tx.installmentPlan.update({
      where: { orderId },
      data: { status: "cancelled", endedAt: now },
    });
    await auditDesk(tx, input, "installment_plan_ended", { reason, previous: plan.value.status });
    await forfeitMembership(tx, plan.value, now, actor);
    return ok({ orderId });
  });
}

interface ReviewedMessage extends DeskTarget {
  readonly sequence: number;
  readonly kind: InstallmentNotice;
}

function settleReview(
  db: Db,
  input: ReviewedMessage,
  action: string,
  data: Prisma.InstallmentMessageUpdateManyMutationInput,
): Promise<DeskResult> {
  return inTransaction(db, async (tx) => {
    const { orderId, clubId, sequence, kind, now } = input;
    const { count } = await tx.installmentMessage.updateMany({
      where: { orderId, clubId, sequence, kind, state: "review" },
      data: { ...data, updatedAt: now },
    });
    if (count === 0) {
      return err(new DomainError("conflict", "installments.message_not_in_review"));
    }
    await auditDesk(tx, input, action, { sequence, kind });
    return ok({ orderId });
  });
}

/** يعيد رسالة لم يتأكد وصولها إلى الطابور. المرسِل يتحقق أنها ما زالت صحيحة قبل إرسالها. */
export function resendInstallmentMessage(db: Db, input: ReviewedMessage): Promise<DeskResult> {
  const { now } = input;
  return settleReview(db, input, "installment_message_requeued", {
    ...{ state: "pending", attempts: 0, nextAttemptAt: now, createdAt: now },
    ...{ lastReason: null, lastStatus: null },
  });
}

/**
 * الموظف أبلغ العميل بنفسه (أوقف رسائل النادي، أو لم تصله): المهلة تُعد من اليوم كأن الرسالة أُرسلت الآن. بدونها
 * يبقى اشتراك من أوقف الرسائل قائمًا مهما تأخر.
 */
export function confirmInstallmentMessage(db: Db, input: ReviewedMessage): Promise<DeskResult> {
  const data = { state: "sent", sentAt: input.now, lastReason: "told_by_staff" };
  return settleReview(db, input, "installment_message_confirmed", data);
}
