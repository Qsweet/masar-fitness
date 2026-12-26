/**
 * إلغاء الحجز وتسجيل الحضور (القراران 173 و178). العميل لا يلغي حصة مؤكدة: الإلغاء للموظف وحده، مدقَّقًا.
 * الإلغاء يعيد الجلسة والمقعد في محفّز الحجز نفسه، وإن كان من النادي مُدّت الصلاحية عند الحاجة. ترتيب
 * الأقفال: الحق ثم الحجز، ثم الموعد داخل المحفّز.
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
import { enqueueCancellationEmails } from "../messaging/cancellation-queue";
import { extendForClubCancellation } from "./validity-extension";

interface LockedBooking {
  readonly id: string;
  readonly status: BookingStatus;
  readonly orderId: string;
  readonly entitlementId: string;
  readonly slotId: string;
  readonly slotStartsAt: Date;
}

function bookingStatus(value: string): BookingStatus {
  const status = BOOKING_STATUSES.find((known) => known === value);
  if (status === undefined) {
    throw new DomainError("invariant", "booking.status_unknown");
  }
  return status;
}

/** الحجز في ناديه، مقفولًا بعد حقه. */
async function lockBooking(
  tx: Tx,
  bookingId: string,
  clubId: string,
): Promise<LockedBooking | undefined> {
  const found = await tx.serviceBooking.findFirst({
    where: { id: bookingId, clubId },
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
      slot: { select: { id: true, startsAt: true } },
    },
  });
  return {
    id: row.id,
    status: bookingStatus(row.status),
    orderId: row.entitlement.orderId,
    entitlementId: found.entitlementId,
    slotId: row.slot.id,
    slotStartsAt: row.slot.startsAt,
  };
}

export interface CancelBookingInput {
  readonly clubId: string;
  readonly bookingId: string;
  /**
   * `staff`: استثناء لحجز عميل، تعود به الجلسة. `club`: تعذّرت الحصة من جانب النادي (غياب المدرب مثلًا)،
   * فتعود الجلسة وتُمدّ الصلاحية عند الحاجة.
   */
  readonly reason: "staff" | "club";
  readonly actor: StaffAuditActor;
  readonly now: Date;
}

export interface CancelledBooking {
  readonly replayed: boolean;
  readonly validityExtended: boolean;
}

async function cancelInTransaction(
  tx: Tx,
  input: CancelBookingInput,
): Promise<Result<CancelledBooking, DomainError>> {
  const booking = await lockBooking(tx, input.bookingId, input.clubId);
  if (booking === undefined) {
    return err(new DomainError("not_found", "booking.not_found"));
  }
  const decision = decideBookingCancellation(booking.status);
  if (!decision.ok) {
    return decision;
  }
  if (decision.value === "replay") {
    return ok({ replayed: true, validityExtended: false });
  }
  const { reason, now } = input;
  await tx.serviceBooking.update({
    where: { id: booking.id },
    data: { status: "cancelled", cancelledAt: now, cancelReason: reason, updatedAt: now },
  });
  await writeAudit(tx, {
    clubId: input.clubId,
    entityType: "order",
    entityId: booking.orderId,
    action: "service_booking_cancelled",
    fromState: "booked",
    toState: "cancelled",
    actor: input.actor,
    data: { bookingId: booking.id, reason },
    at: now,
  });
  const validityExtended = reason === "club" && (await compensate(tx, input, booking));
  return ok({ replayed: false, validityExtended });
}

/** ما يلزم حين يلغي النادي: تمديد الصلاحية إن قصرت، ورسالة إلى صاحب الحجز. هل مُدّت الصلاحية؟ */
async function compensate(
  tx: Tx,
  { clubId, actor, now }: CancelBookingInput,
  booking: LockedBooking,
): Promise<boolean> {
  const extended = await extendForClubCancellation(tx, {
    clubId,
    entitlementIds: [booking.entitlementId],
    slotId: booking.slotId,
    slotStartsAt: booking.slotStartsAt,
    actor,
    now,
  });
  await enqueueCancellationEmails(tx, {
    clubId,
    bookingIds: [booking.id],
    extendedEntitlementIds: extended,
    now,
  });
  return extended.length > 0;
}

/**
 * يلغي الموظف حجزًا ويعيد جلسته ومقعده، بسطر تدقيق يحمل السبب. لا مسار للعميل: الحصة المؤكدة لا يلغيها.
 */
export function cancelServiceBooking(
  db: Db,
  input: CancelBookingInput,
): Promise<Result<CancelledBooking, DomainError>> {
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
