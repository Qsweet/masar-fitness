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

export interface UnpaidRow {
  readonly sequence: number;
  readonly dueOn: Date | null;
}

export interface SentNotice {
  readonly sequence: number;
  readonly kind: string;
  readonly sentAt: Date | null;
}

type PlanClock = Pick<
  LockedPlan,
  "status" | "graceDays" | "freezeDays" | "suspendedAt" | "timeZone"
>;

/** الأقساط بترتيبها، ومتى أُرسل تنبيه كل قسط فعلًا: المهلة تُعد من الإرسال لا من الإدراج. */
export function toPlanDay(
  { status, timeZone, suspendedAt, graceDays, freezeDays }: PlanClock,
  unpaid: readonly UnpaidRow[],
  sent: readonly SentNotice[],
  now: Date,
): PlanDay {
  const dayOf = (at: Date | null | undefined) =>
    at === null || at === undefined ? null : plainDateInZone(at, timeZone);
  const suspensionSent = sent.find(
    ({ kind, sentAt }) =>
      kind === "suspended" && suspendedAt !== null && sentAt !== null && sentAt >= suspendedAt,
  );
  return {
    today: plainDateInZone(now, timeZone),
    status: status === "suspended" ? "suspended" : "active",
    graceDays,
    freezeDays,
    suspendedOn: dayOf(suspendedAt),
    suspensionSentOn: dayOf(suspensionSent?.sentAt),
    unpaid: unpaid.map(({ sequence, dueOn }) => {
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

/** حقائق الخطة المقفولة اليوم. */
export async function loadPlanDay(tx: Tx, plan: LockedPlan, now: Date): Promise<PlanDay> {
  const { orderId } = plan;
  const [unpaid, sent] = await Promise.all([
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
  return toPlanDay(plan, unpaid, sent, now);
}

/** دفعة تجري الآن عند المزوّد لهذه الخطة: لا يتغير حالها ولا مواعيدها قبل أن تُحسم. */
export async function hasLivePayment(tx: Tx, orderId: string): Promise<boolean> {
  const rows = await tx.$queryRaw<{ live: boolean }[]>`
    SELECT EXISTS (SELECT 1 FROM payment_attempts a
      WHERE a.order_id = ${orderId}::uuid AND payment_attempt_is_live(a.status, a.settled_at)) AS live`;
  return rows[0]?.live === true;
}
