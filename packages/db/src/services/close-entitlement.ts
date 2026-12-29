/**
 * إغلاق حق خدمة سارٍ (القرار 173): بعد استرداد أو دفعة معكوسة أو قرار إداري. يلغي حجوزاته القادمة ويحرّر
 * مقاعدها في المعاملة نفسها، ثم يغلق الحق نهائيًا. تسجيل الاسترداد الكلي يستدعيه (`refund-rights`)، وإغلاق
 * حادثة «رجع المال» مرفوض ما دام الحق مفتوحًا.
 *
 * ترتيب الأقفال: الطلب، ثم الحق، ثم المواعيد بترتيب المعرّف.
 */
import {
  DomainError,
  err,
  isEntitlementStatus,
  ok,
  type Result,
  type StaffCloseReason,
} from "@masar/domain";
import type { Db } from "../client";
import { writeAudit, type StaffAuditActor } from "../commerce/audit";
import { inTransaction, type Tx } from "../commerce/transaction";
import { lockOrderInClub } from "../orders-admin/locks";
import { retryOnDeadlock } from "./deadlock-retry";

export interface CloseEntitlementInput {
  readonly orderId: string;
  readonly clubId: string;
  /** رمز من القائمة المغلقة؛ لا نص حر. */
  readonly reason: StaffCloseReason;
  readonly actor: StaffAuditActor;
  readonly now: Date;
}

export interface ClosedEntitlement {
  readonly entitlementId: string;
  /** حجوزات قادمة أُلغيت وحُرّرت مقاعدها. */
  readonly cancelledBookings: number;
  readonly replayed: boolean;
}

async function lockEntitlementOfOrder(tx: Tx, orderId: string) {
  const rows = await tx.$queryRaw<{ id: string; status: string }[]>`
    SELECT id::text AS id, status FROM service_entitlements
    WHERE order_id = ${orderId}::uuid FOR UPDATE`;
  return rows[0];
}

/** يلغي الحجوزات القادمة المحجوزة. ما بدأ موعده يبقى ليحسمه الموظف حضورًا أو غيابًا. */
async function cancelUpcomingBookings(tx: Tx, entitlementId: string, now: Date): Promise<number> {
  await tx.$queryRaw`
    SELECT s.id::text AS id FROM service_slots s
    WHERE s.starts_at > ${now} AND s.id IN (SELECT b.slot_id FROM service_bookings b
      WHERE b.entitlement_id = ${entitlementId}::uuid AND b.status = 'booked')
    ORDER BY s.id FOR UPDATE OF s`;
  return tx.$executeRaw`
    UPDATE service_bookings b SET status = 'cancelled', cancelled_at = ${now},
      cancel_reason = 'entitlement_closed', updated_at = ${now}
    FROM service_slots s
    WHERE b.entitlement_id = ${entitlementId}::uuid AND b.status = 'booked'
      AND s.id = b.slot_id AND s.starts_at > ${now}`;
}

/** الإغلاق داخل معاملة المستدعي (تسجيل الاسترداد، القرار 214). */
export async function closeEntitlementIn(
  tx: Tx,
  input: CloseEntitlementInput,
): Promise<Result<ClosedEntitlement, DomainError>> {
  const order = await lockOrderInClub(tx, input.orderId, input.clubId);
  const entitlement = order === undefined ? undefined : await lockEntitlementOfOrder(tx, order.id);
  if (
    order === undefined ||
    entitlement === undefined ||
    !isEntitlementStatus(entitlement.status)
  ) {
    return err(new DomainError("not_found", "service_entitlement.not_found"));
  }
  if (entitlement.status === "closed") {
    return ok({ entitlementId: entitlement.id, cancelledBookings: 0, replayed: true });
  }
  // المعلّق يُغلق مع إنهاء طلبه أو إلغائه، لا من هنا
  if (entitlement.status === "pending") {
    return err(new DomainError("conflict", "service_entitlement.not_active"));
  }
  const cancelledBookings = await cancelUpcomingBookings(tx, entitlement.id, input.now);
  await tx.serviceEntitlement.update({
    where: { id: entitlement.id },
    data: {
      status: "closed",
      closedAt: input.now,
      closedReason: input.reason,
      updatedAt: input.now,
    },
  });
  await writeAudit(tx, {
    clubId: input.clubId,
    entityType: "order",
    entityId: order.id,
    action: "service_entitlement_closed",
    fromState: "active",
    toState: "closed",
    actor: input.actor,
    data: { entitlementId: entitlement.id, reason: input.reason, cancelledBookings },
    at: input.now,
  });
  return ok({ entitlementId: entitlement.id, cancelledBookings, replayed: false });
}

/** يغلق حق الطلب ويحرّر مواعيده القادمة. الإغلاق نهائي (محفّز)، والنداء الثاني إعادة بلا كتابة. */
export function closeServiceEntitlement(
  db: Db,
  input: CloseEntitlementInput,
): Promise<Result<ClosedEntitlement, DomainError>> {
  return retryOnDeadlock(db, () => inTransaction(db, (tx) => closeEntitlementIn(tx, input)));
}
