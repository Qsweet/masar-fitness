/**
 * حجز موعد على حق خدمة (القرار 173). معاملة واحدة بترتيب أقفال ثابت: العميل ثم الحق ثم الموعد، وهو ترتيب
 * محفّز الحجز نفسه. القرار في المجال يعطي السبب؛ والعدّادان (`sessions_booked` و`booked_count`) بقيديهما
 * هما السدّ ضد الحجز فوق الطاقة أو فوق الجلسات تحت التزامن.
 */
import {
  DomainError,
  decideBooking,
  err,
  isEntitlementStatus,
  isWithinVenueHours,
  ok,
  serviceValidUntil,
  type BookingFacts,
  type HoursSetting,
  type Result,
  type VenueRules,
} from "@masar/domain";
import type { Db } from "../client";
import { writeAudit, type StaffAuditActor } from "../commerce/audit";
import { lockCustomer } from "../commerce/locks";
import { inTransaction, type Tx } from "../commerce/transaction";
import { categoryOf, packageOf } from "./entitlement-read";
import { loadVenueRules } from "./settings";
import { mapServiceDbError } from "./sql-errors";
import { retryOnDeadlock } from "./deadlock-retry";

/** من يطلب: عميل بمعرّفه من جلسته المتحقق منها، أو موظف اللوحة. */
export type BookingActor =
  | { readonly kind: "customer"; readonly customerId: string }
  | { readonly kind: "staff"; readonly actor: StaffAuditActor };

export interface BookSlotInput {
  readonly clubId: string;
  readonly entitlementId: string;
  readonly slotId: string;
  readonly by: BookingActor;
  /** إعداد `club.hours` المنشور: لا حجز لموعد صار خارج ساعات المرفق. */
  readonly facilityHours: HoursSetting;
  readonly now: Date;
}

export interface BookedSlot {
  readonly bookingId: string;
}

export function auditActor(by: BookingActor): "customer" | StaffAuditActor {
  return by.kind === "customer" ? "customer" : by.actor;
}

/** الحق في ناديه، ولصاحبه وحده حين يطلب العميل. */
async function findEntitlement(tx: Tx, input: BookSlotInput) {
  const owner = input.by.kind === "customer" ? { customerId: input.by.customerId } : {};
  return tx.serviceEntitlement.findFirst({
    where: { id: input.entitlementId, clubId: input.clubId, ...owner },
    select: { id: true, customerId: true, orderId: true },
  });
}

async function lockEntitlement(tx: Tx, entitlementId: string) {
  await tx.$queryRaw`
    SELECT id::text AS id FROM service_entitlements WHERE id = ${entitlementId}::uuid FOR UPDATE`;
  return tx.serviceEntitlement.findUniqueOrThrow({ where: { id: entitlementId } });
}

async function lockSlot(tx: Tx, slotId: string, clubId: string) {
  await tx.$queryRaw`
    SELECT id::text AS id FROM service_slots
    WHERE id = ${slotId}::uuid AND club_id = ${clubId}::uuid FOR UPDATE`;
  return tx.serviceSlot.findFirst({ where: { id: slotId, clubId } });
}

/** حادثة دفع معكوسة لم تُغلق على طلب الحق: لا حجز جديد حتى تُحسم. */
async function isPaymentUnderReview(tx: Tx, orderId: string): Promise<boolean> {
  const open = await tx.paymentIncident.findFirst({
    where: { orderId, kind: "provider_reversed", resolvedAt: null },
    select: { id: true },
  });
  return open !== null;
}

export type EntitlementRow = Awaited<ReturnType<typeof lockEntitlement>>;
type SlotRow = NonNullable<Awaited<ReturnType<typeof lockSlot>>>;

export type BookingHistory = Omit<BookingFacts, "slot">;

/**
 * الحق وحجوزاته وحجوزات صاحبه المتقاطعة مع `range`: ما يلزم القرار غير الموعد نفسه. يقرؤه الحجز تحت أقفاله
 * لموعد واحد، وتقرؤه قائمة المواعيد لنافذة كاملة، فالسبب المعروض هو السبب المفروض.
 */
export async function loadBookingHistory(
  tx: Tx,
  entitlement: EntitlementRow,
  range: { readonly startsAt: Date; readonly endsAt: Date },
): Promise<BookingHistory> {
  const live = { status: { not: "cancelled" } };
  const own = await tx.serviceBooking.findMany({
    where: { entitlementId: entitlement.id, ...live },
    select: { slot: { select: { startsAt: true } } },
  });
  const cancelledByClub = await tx.serviceBooking.findMany({
    where: { entitlementId: entitlement.id, cancelReason: { in: ["club", "slot_cancelled"] } },
    select: { slot: { select: { startsAt: true } } },
  });
  const overlapping = await tx.serviceBooking.findMany({
    where: {
      customerId: entitlement.customerId,
      ...live,
      slot: { startsAt: { lt: range.endsAt }, endsAt: { gt: range.startsAt } },
    },
    select: { slot: { select: { startsAt: true, endsAt: true } } },
  });
  if (!isEntitlementStatus(entitlement.status)) {
    throw new DomainError("invariant", "service_entitlement.status_unknown");
  }
  return {
    entitlement: {
      status: entitlement.status,
      category: categoryOf(entitlement.category),
      package: packageOf(entitlement),
      validUntil: entitlement.validUntil,
      paidUntil:
        entitlement.orderPaidAt === null
          ? null
          : serviceValidUntil(entitlement.orderPaidAt, entitlement.validityDays),
      sessionsBooked: entitlement.sessionsBooked,
      paymentUnderReview: await isPaymentUnderReview(tx, entitlement.orderId),
    },
    entitlementBookingStarts: own.map((booking) => booking.slot.startsAt),
    clubCancelledStarts: cancelledByClub.map((booking) => booking.slot.startsAt),
    customerBookings: overlapping.map((booking) => booking.slot),
  };
}

export function slotFacts(
  slot: Pick<
    SlotRow,
    "status" | "category" | "startsAt" | "endsAt" | "capacity" | "bookedCount" | "fullCapacity"
  >,
  venue: VenueRules,
): BookingFacts["slot"] {
  const category = categoryOf(slot.category);
  return {
    status: slot.status === "open" ? "open" : "cancelled",
    category,
    withinVenueHours: isWithinVenueHours({ ...slot, category }, venue),
    startsAt: slot.startsAt,
    endsAt: slot.endsAt,
    // خرج من خطة المدرب: لا يقبل حجزًا جديدًا ولو أُلغي أحد حجوزاته قبل الدورة التالية
    capacity: slot.fullCapacity === null ? slot.capacity : slot.bookedCount,
    bookedCount: slot.bookedCount,
  };
}

async function bookInTransaction(
  tx: Tx,
  input: BookSlotInput,
): Promise<Result<BookedSlot, DomainError>> {
  const found = await findEntitlement(tx, input);
  if (found === null) {
    return err(new DomainError("not_found", "booking.entitlement_not_found"));
  }
  await lockCustomer(tx, found.customerId);
  const entitlement = await lockEntitlement(tx, found.id);
  const slot = await lockSlot(tx, input.slotId, input.clubId);
  if (slot === null) {
    return err(new DomainError("not_found", "booking.slot_not_found"));
  }
  const venue = await loadVenueRules(tx, input.clubId, input.facilityHours);
  const history = await loadBookingHistory(tx, entitlement, slot);
  const decision = decideBooking({ ...history, slot: slotFacts(slot, venue) }, input.now);
  if (!decision.ok) {
    return decision;
  }
  const booking = await tx.serviceBooking.create({
    data: {
      clubId: input.clubId,
      entitlementId: entitlement.id,
      slotId: slot.id,
      customerId: entitlement.customerId,
      category: slot.category,
      createdAt: input.now,
      updatedAt: input.now,
    },
    select: { id: true },
  });
  await writeAudit(tx, {
    clubId: input.clubId,
    entityType: "order",
    entityId: entitlement.orderId,
    action: "service_booking_created",
    fromState: null,
    toState: "booked",
    actor: auditActor(input.by),
    data: { bookingId: booking.id, slotId: slot.id },
    at: input.now,
  });
  return ok({ bookingId: booking.id });
}

/**
 * يحجز موعدًا مؤكدًا: العميل لا يلغيه بعدها (القرار 178). لا حجز فوق الطاقة، ولا فوق الجلسات الباقية، ولا بعد نهاية الصلاحية، ولا موعدين متداخلين
 * للعميل، ولا على حق غير سارٍ. السباق الذي يفوت القرار يرفضه قيد القاعدة ويُرجَع بسببه.
 */
export async function bookServiceSlot(
  db: Db,
  input: BookSlotInput,
): Promise<Result<BookedSlot, DomainError>> {
  try {
    return await retryOnDeadlock(db, () => inTransaction(db, (tx) => bookInTransaction(tx, input)));
  } catch (error) {
    const mapped = mapServiceDbError(error);
    if (mapped !== undefined) {
      return err(mapped);
    }
    throw error;
  }
}
