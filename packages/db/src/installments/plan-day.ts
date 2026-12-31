/** حقائق خطة قائمة في يوم بعينه بتوقيت النادي، تقرؤها الدورة اليومية وتسوية القسط. */
import { DomainError, plainDateInZone, type PlanDay } from "@masar/domain";
import { plainDateFromColumn } from "../commerce/load-customer";
import type { Tx } from "../commerce/transaction";
import type { InstallmentPlanStatus } from "../generated/prisma/client";

export interface LockedPlan {
  readonly orderId: string;
  readonly clubId: string;
  readonly customerId: string;
  readonly currency: string;
  readonly timeZone: string;
  readonly status: InstallmentPlanStatus;
  readonly graceDays: number;
  readonly freezeDays: number;
  readonly suspendedAt: Date | null;
}

/** يقفل الطلب ثم خطته. null: الطلب غير مقسَّط أو غير موجود. */
export async function lockPlan(tx: Tx, orderId: string): Promise<LockedPlan | null> {
  await tx.$queryRaw`SELECT 1 FROM orders WHERE id = ${orderId}::uuid FOR UPDATE`;
  await tx.$queryRaw`SELECT 1 FROM installment_plans WHERE order_id = ${orderId}::uuid FOR UPDATE`;
  const row = await tx.installmentPlan.findUnique({
    where: { orderId },
    include: {
      order: { select: { currency: true } },
      club: { select: { timezone: true } },
    },
  });
  return row === null
    ? null
    : {
        orderId,
        clubId: row.clubId,
        customerId: row.customerId,
        currency: row.order.currency,
        timeZone: row.club.timezone,
        status: row.status,
        graceDays: row.graceDays,
        freezeDays: row.freezeDays,
        suspendedAt: row.suspendedAt,
      };
}

/** ما لم يُسدد، ومتى أُرسل تنبيه كل قسط فعلًا: المهلة تُعد من الإرسال لا من الإدراج. */
export async function loadPlanDay(tx: Tx, plan: LockedPlan, now: Date): Promise<PlanDay> {
  const { orderId, timeZone, suspendedAt, graceDays, freezeDays } = plan;
  const [rows, sent] = await Promise.all([
    tx.installment.findMany({
      where: { orderId, paidAt: null },
      orderBy: { sequence: "asc" },
      select: { sequence: true, dueOn: true },
    }),
    tx.installmentMessage.findMany({
      where: { orderId, state: "sent", kind: { in: ["due", "suspended"] } },
      select: { sequence: true, kind: true, sentAt: true },
    }),
  ]);
  const dayOf = (at: Date | null | undefined) =>
    at === null || at === undefined ? null : plainDateInZone(at, timeZone);
  const suspensionSent = sent.find(
    ({ kind, sentAt }) =>
      kind === "suspended" && suspendedAt !== null && sentAt !== null && sentAt >= suspendedAt,
  );
  return {
    today: plainDateInZone(now, timeZone),
    status: plan.status === "suspended" ? "suspended" : "active",
    graceDays,
    freezeDays,
    suspendedOn: dayOf(suspendedAt),
    suspensionSentOn: dayOf(suspensionSent?.sentAt),
    unpaid: rows.map(({ sequence, dueOn }) => {
      if (dueOn === null) {
        throw new DomainError("invariant", "installments.due_date_missing");
      }
      const notice = sent.find((item) => item.kind === "due" && item.sequence === sequence);
      return {
        sequence,
        dueOn: plainDateFromColumn(dueOn),
        noticeSentOn: dayOf(notice?.sentAt),
      };
    }),
  };
}
