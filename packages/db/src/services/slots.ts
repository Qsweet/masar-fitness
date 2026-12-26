/**
 * المواعيد (القرار 173): مدرب ووقت وطاقة. الموعد يُنشأ داخل توفر المدرب، ولا يتداخل موعدان مفتوحان له
 * (محفّز تحت قفل صفه)، ووقته لا يُعدَّل: يُلغى ويُنشأ غيره. الإلغاء يلغي حجوزاته ويعيد جلساتها.
 */
import { DomainError, decideSlot, err, ok, type Result, type ServiceCategory } from "@masar/domain";
import type { Db } from "../client";
import { writeAudit, type StaffAuditActor } from "../commerce/audit";
import { inTransaction, type Tx } from "../commerce/transaction";
import { loadCoachAvailability, lockCoach } from "./coaches";
import { categoryOf } from "./entitlement-read";
import { mapServiceDbError } from "./sql-errors";

export interface CreateSlotInput {
  readonly clubId: string;
  readonly coachId: string;
  readonly startsAt: Date;
  readonly endsAt: Date;
  readonly capacity: number;
  readonly actor: StaffAuditActor;
  readonly now: Date;
}

async function createInTransaction(
  tx: Tx,
  input: CreateSlotInput,
): Promise<Result<{ slotId: string }, DomainError>> {
  const coach = await lockCoach(tx, input.coachId, input.clubId);
  if (coach === undefined) {
    return err(new DomainError("not_found", "coach.not_found"));
  }
  const decision = decideSlot(
    {
      startsAt: input.startsAt,
      endsAt: input.endsAt,
      capacity: input.capacity,
      coachActive: coach.active,
      availability: await loadCoachAvailability(tx, coach.id),
    },
    input.now,
  );
  if (!decision.ok) {
    return decision;
  }
  const slot = await tx.serviceSlot.create({
    data: {
      clubId: input.clubId,
      coachId: coach.id,
      category: coach.category,
      startsAt: input.startsAt,
      endsAt: input.endsAt,
      capacity: input.capacity,
      createdAt: input.now,
      updatedAt: input.now,
    },
    select: { id: true },
  });
  await writeAudit(tx, {
    clubId: input.clubId,
    entityType: "club",
    entityId: input.clubId,
    action: "service_slot_created",
    fromState: null,
    toState: "open",
    actor: input.actor,
    data: { slotId: slot.id, coachId: coach.id, capacity: input.capacity },
    at: input.now,
  });
  return ok({ slotId: slot.id });
}

/** ينشئ موعدًا مفتوحًا لمدرب مفعّل داخل توفره. تداخل مواعيده ⇒ `slot.coach_overlap`. */
export async function createServiceSlot(
  db: Db,
  input: CreateSlotInput,
): Promise<Result<{ slotId: string }, DomainError>> {
  try {
    return await inTransaction(db, (tx) => createInTransaction(tx, input));
  } catch (error) {
    const mapped = mapServiceDbError(error);
    if (mapped !== undefined) {
      return err(mapped);
    }
    throw error;
  }
}

export interface CancelSlotInput {
  readonly clubId: string;
  readonly slotId: string;
  readonly actor: StaffAuditActor;
  readonly now: Date;
}

export interface CancelledSlot {
  readonly cancelledBookings: number;
  readonly replayed: boolean;
}

interface LockedSlot {
  readonly id: string;
  readonly status: string;
  readonly starts_at: Date;
}

/** الترتيب الثابت للأقفال: الحقوق (بترتيب المعرّف) ثم الموعد، كما يأخذها محفّز الحجز. */
async function lockSlotAfterEntitlements(tx: Tx, input: CancelSlotInput) {
  await tx.$queryRaw`
    SELECT e.id::text AS id FROM service_entitlements e
    WHERE e.id IN (SELECT b.entitlement_id FROM service_bookings b
      WHERE b.slot_id = ${input.slotId}::uuid AND b.status = 'booked')
    ORDER BY e.id FOR UPDATE OF e`;
  const rows = await tx.$queryRaw<LockedSlot[]>`
    SELECT id::text AS id, status, starts_at FROM service_slots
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
    return ok({ cancelledBookings: 0, replayed: true });
  }
  // موعد بدأ قد يحمل حضورًا مسجَّلًا: لا يُلغى، وحجوزه يحسمها الموظف واحدًا واحدًا
  if (slot.starts_at.getTime() <= input.now.getTime()) {
    return err(new DomainError("conflict", "slot.already_started"));
  }
  const cancelledBookings = await tx.$executeRaw`
    UPDATE service_bookings SET status = 'cancelled', cancelled_at = ${input.now},
      cancel_reason = 'slot_cancelled', updated_at = ${input.now}
    WHERE slot_id = ${slot.id}::uuid AND status = 'booked'`;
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
    data: { slotId: slot.id, cancelledBookings },
    at: input.now,
  });
  return ok({ cancelledBookings, replayed: false });
}

/** يلغي موعدًا قادمًا: حجوزاته تُلغى وجلساتها تعود إلى أصحابها في المعاملة نفسها. */
export function cancelServiceSlot(
  db: Db,
  input: CancelSlotInput,
): Promise<Result<CancelledSlot, DomainError>> {
  return inTransaction(db, (tx) => cancelInTransaction(tx, input));
}

export interface BookableSlot {
  readonly id: string;
  readonly category: ServiceCategory;
  readonly startsAt: Date;
  readonly endsAt: Date;
  readonly seatsLeft: number;
  /** الملف العام وحده: المعرّف والاسم. */
  readonly coach: { readonly id: string; readonly nameAr: string; readonly nameEn: string };
}

export interface BookableSlotsQuery {
  readonly clubId: string;
  readonly category: ServiceCategory;
  /** نافذة العرض `[from, until)`؛ ما بدأ قبل `from` لا يُعرض. */
  readonly from: Date;
  readonly until: Date;
}

const MAX_BOOKABLE_SLOTS = 200;

/** المواعيد المفتوحة القادمة التي فيها مقعد، لمدربين مفعّلين، بترتيب الوقت. */
export async function listBookableSlots(
  db: Db,
  query: BookableSlotsQuery,
): Promise<readonly BookableSlot[]> {
  const rows = await db.serviceSlot.findMany({
    where: {
      clubId: query.clubId,
      category: query.category,
      status: "open",
      startsAt: { gt: query.from, lt: query.until },
      coach: { active: true },
    },
    orderBy: [{ startsAt: "asc" }, { id: "asc" }],
    take: MAX_BOOKABLE_SLOTS,
    select: {
      id: true,
      category: true,
      startsAt: true,
      endsAt: true,
      capacity: true,
      bookedCount: true,
      coach: { select: { id: true, nameAr: true, nameEn: true } },
    },
  });
  return rows
    .filter((row) => row.bookedCount < row.capacity)
    .map((row) => ({
      id: row.id,
      category: categoryOf(row.category),
      startsAt: row.startsAt,
      endsAt: row.endsAt,
      seatsLeft: row.capacity - row.bookedCount,
      coach: row.coach,
    }));
}
