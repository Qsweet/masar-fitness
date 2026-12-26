/**
 * إلغاء الحجز وتسجيل الحضور (القرار 173). الإلغاء يعيد الجلسة والمقعد في محفّز الحجز نفسه، فلا مسار يلغي
 * دون أن يحرّر. ترتيب الأقفال: الحق ثم الحجز، ثم الموعد داخل المحفّز.
 */
import {
  BOOKING_STATUSES,
  DomainError,
  decideAttendance,
  decideBookingCancellation,
  err,
  ok,
  type AttendanceMark,
  type BookingStatus,
  type Result,
} from "@masar/domain";
import type { Db } from "../client";
import { writeAudit, type StaffAuditActor } from "../commerce/audit";
import { inTransaction, type Tx } from "../commerce/transaction";
import { auditActor, type BookingActor } from "./bookings";
import { getServiceCancelWindow } from "./settings";

interface LockedBooking {
  readonly id: string;
  readonly status: BookingStatus;
  readonly orderId: string;
  readonly slotStartsAt: Date;
}

function bookingStatus(value: string): BookingStatus {
  const status = BOOKING_STATUSES.find((known) => known === value);
  if (status === undefined) {
    throw new DomainError("invariant", "booking.status_unknown");
  }
  return status;
}

/** الحجز في ناديه (ولصاحبه حين يطلب العميل)، مقفولًا بعد حقه. */
async function lockBooking(
  tx: Tx,
  bookingId: string,
  clubId: string,
  customerId?: string,
): Promise<LockedBooking | undefined> {
  const found = await tx.serviceBooking.findFirst({
    where: { id: bookingId, clubId, ...(customerId === undefined ? {} : { customerId }) },
    select: { entitlementId: true },
  });
  if (found === null) {
    return undefined;
  }
  await tx.$queryRaw`
    SELECT id::text AS id FROM service_entitlements
    WHERE id = ${found.entitlementId}::uuid FOR UPDATE`;
  await tx.$queryRaw`
    SELECT id::text AS id FROM service_bookings WHERE id = ${bookingId}::uuid FOR UPDATE`;
  const row = await tx.serviceBooking.findUniqueOrThrow({
    where: { id: bookingId },
    select: {
      id: true,
      status: true,
      entitlement: { select: { orderId: true } },
      slot: { select: { startsAt: true } },
    },
  });
  return {
    id: row.id,
    status: bookingStatus(row.status),
    orderId: row.entitlement.orderId,
    slotStartsAt: row.slot.startsAt,
  };
}

export interface CancelBookingInput {
  readonly clubId: string;
  readonly bookingId: string;
  readonly by: BookingActor;
  readonly now: Date;
}

async function cancelInTransaction(
  tx: Tx,
  input: CancelBookingInput,
): Promise<Result<{ replayed: boolean }, DomainError>> {
  const { by } = input;
  const owner = by.kind === "customer" ? by.customerId : undefined;
  const booking = await lockBooking(tx, input.bookingId, input.clubId, owner);
  if (booking === undefined) {
    return err(new DomainError("not_found", "booking.not_found"));
  }
  const decision = decideBookingCancellation(
    {
      status: booking.status,
      slotStartsAt: booking.slotStartsAt,
      cancelWindowMinutes: await getServiceCancelWindow(tx, input.clubId),
    },
    by.kind,
    input.now,
  );
  if (!decision.ok) {
    return decision;
  }
  if (decision.value === "replay") {
    return ok({ replayed: true });
  }
  await tx.serviceBooking.update({
    where: { id: booking.id },
    data: {
      status: "cancelled",
      cancelledAt: input.now,
      cancelReason: by.kind,
      updatedAt: input.now,
    },
  });
  await writeAudit(tx, {
    clubId: input.clubId,
    entityType: "order",
    entityId: booking.orderId,
    action: "service_booking_cancelled",
    fromState: "booked",
    toState: "cancelled",
    actor: auditActor(by),
    data: { bookingId: booking.id, reason: by.kind },
    at: input.now,
  });
  return ok({ replayed: false });
}

/**
 * يلغي حجزًا ويعيد جلسته ومقعده. الموظف في أي وقت؛ والعميل قبل الموعد بمهلة النادي، وبلا مهلة محسومة
 * لا إلغاء ذاتي له.
 */
export function cancelServiceBooking(
  db: Db,
  input: CancelBookingInput,
): Promise<Result<{ replayed: boolean }, DomainError>> {
  return inTransaction(db, (tx) => cancelInTransaction(tx, input));
}

export interface MarkAttendanceInput {
  readonly clubId: string;
  readonly bookingId: string;
  readonly mark: AttendanceMark;
  readonly actor: StaffAuditActor;
  readonly now: Date;
}

/** يسجّل الحضور أو الغياب بعد بدء الموعد، أو يصحّح بينهما. الجلسة مستهلكة في الحالتين. */
export function markServiceAttendance(
  db: Db,
  input: MarkAttendanceInput,
): Promise<Result<{ replayed: boolean }, DomainError>> {
  return inTransaction<{ replayed: boolean }>(db, async (tx) => {
    const booking = await lockBooking(tx, input.bookingId, input.clubId);
    if (booking === undefined) {
      return err(new DomainError("not_found", "booking.not_found"));
    }
    const decision = decideAttendance(booking, input.mark, input.now);
    if (!decision.ok) {
      return decision;
    }
    if (decision.value === "replay") {
      return ok({ replayed: true });
    }
    await tx.serviceBooking.update({
      where: { id: booking.id },
      data: { status: input.mark, updatedAt: input.now },
    });
    await writeAudit(tx, {
      clubId: input.clubId,
      entityType: "order",
      entityId: booking.orderId,
      action: "service_booking_marked",
      fromState: booking.status,
      toState: input.mark,
      actor: input.actor,
      data: { bookingId: booking.id },
      at: input.now,
    });
    return ok({ replayed: false });
  });
}
