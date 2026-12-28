/**
 * إلغاء النادي لموعد (القرار 178): تعذّر تقديم الحصة من جانبه، فتعود الجلسات وتُمدّ الصلاحية عند الحاجة.
 */
import { DomainError, err, ok, type Result, type SlotCancelReason } from "@masar/domain";
import type { Db } from "../client";
import { writeAudit, type StaffAuditActor } from "../commerce/audit";
import { inTransaction, type Tx } from "../commerce/transaction";
import { enqueueCancellationEmails } from "../messaging/cancellation-queue";
import { extendForClubCancellation } from "./validity-extension";
import { retryOnDeadlock } from "./deadlock-retry";

export interface CancelSlotInput {
  readonly clubId: string;
  readonly slotId: string;
  /** سبب الإلغاء كما اختاره الموظف؛ يُكتب في التدقيق. */
  readonly reason?: SlotCancelReason;
  /** عدد الحجوزات الذي عرضته صفحة التأكيد: حجز وصل بعدها يعيد الموظف إليها بالعدد الجديد. */
  readonly expectedBookings?: number;
  readonly actor: StaffAuditActor;
  readonly now: Date;
}

export interface CancelledSlot {
  readonly cancelledBookings: number;
  /** حقوق مُدّت صلاحيتها لأن الإلغاء من النادي. */
  readonly extendedEntitlements: number;
  readonly replayed: boolean;
}

interface LockedSlot {
  readonly id: string;
  readonly status: string;
  readonly starts_at: Date;
  /** عدّاد الصف المقفول: يشمل حجزًا اعتُمد أثناء انتظار القفل، خلاف عدٍّ فرعي في الجملة نفسها. */
  readonly booked: number;
}

/** الترتيب الثابت للأقفال: الحقوق (بترتيب المعرّف) ثم الموعد، كما يأخذها محفّز الحجز. */
async function lockSlotAfterEntitlements(tx: Tx, input: CancelSlotInput) {
  await tx.$queryRaw`
    SELECT e.id::text AS id FROM service_entitlements e
    WHERE e.id IN (SELECT b.entitlement_id FROM service_bookings b
      WHERE b.slot_id = ${input.slotId}::uuid AND b.status = 'booked')
    ORDER BY e.id FOR UPDATE OF e`;
  const rows = await tx.$queryRaw<LockedSlot[]>`
    SELECT id::text AS id, status, starts_at, booked_count AS booked
    FROM service_slots
    WHERE id = ${input.slotId}::uuid AND club_id = ${input.clubId}::uuid FOR UPDATE`;
  return rows[0];
}

async function cancelInTransaction(
  tx: Tx,
  input: CancelSlotInput,
): Promise<Result<CancelledSlot, DomainError>> {
  const slot = await lockSlotAfterEntitlements(tx, input);
  if (slot === undefined) {
    return err(new DomainError("not_found", "slot.not_found"));
  }
  if (slot.status === "cancelled") {
    return ok({ cancelledBookings: 0, extendedEntitlements: 0, replayed: true });
  }
  // موعد بدأ قد يحمل حضورًا مسجَّلًا: لا يُلغى، وحجوزه يحسمها الموظف واحدًا واحدًا
  if (slot.starts_at.getTime() <= input.now.getTime()) {
    return err(new DomainError("conflict", "slot.already_started"));
  }
  if (input.expectedBookings !== undefined && input.expectedBookings !== slot.booked) {
    return err(new DomainError("conflict", "slot.bookings_changed"));
  }
  const cancelled = await tx.$queryRaw<{ id: string; entitlement_id: string }[]>`
    UPDATE service_bookings SET status = 'cancelled', cancelled_at = ${input.now},
      cancel_reason = 'slot_cancelled', updated_at = ${input.now}
    WHERE slot_id = ${slot.id}::uuid AND status = 'booked'
    RETURNING id::text AS id, entitlement_id::text AS entitlement_id`;
  const cancelledBookings = cancelled.length;
  const extended = await extendForClubCancellation(tx, {
    clubId: input.clubId,
    entitlementIds: cancelled.map((row) => row.entitlement_id),
    slotId: slot.id,
    slotStartsAt: slot.starts_at,
    actor: input.actor,
    now: input.now,
  });
  const extendedEntitlements = extended.length;
  await enqueueCancellationEmails(tx, {
    clubId: input.clubId,
    bookingIds: cancelled.map((row) => row.id),
    extendedEntitlementIds: extended,
    now: input.now,
  });
  await tx.$executeRaw`
    UPDATE service_slots SET status = 'cancelled', cancelled_at = ${input.now}, updated_at = ${input.now}
    WHERE id = ${slot.id}::uuid AND status = 'open'`;
  await writeAudit(tx, {
    clubId: input.clubId,
    entityType: "club",
    entityId: input.clubId,
    action: "service_slot_cancelled",
    fromState: "open",
    toState: "cancelled",
    actor: input.actor,
    data: {
      slotId: slot.id,
      reason: input.reason ?? null,
      cancelledBookings,
      extendedEntitlements,
    },
    at: input.now,
  });
  return ok({ cancelledBookings, extendedEntitlements, replayed: false });
}

/**
 * يلغي موعدًا قادمًا: حجوزاته تُلغى وجلساتها تعود إلى أصحابها في المعاملة نفسها، ومن قصرت صلاحيته عن أسبوع
 * بعد الحصة تُمدّ له ليحجز بديلها، ولكل حجز رسالة في الطابور (القرار 182).
 */
export function cancelServiceSlot(
  db: Db,
  input: CancelSlotInput,
): Promise<Result<CancelledSlot, DomainError>> {
  return retryOnDeadlock(db, () => inTransaction(db, (tx) => cancelInTransaction(tx, input)));
}
