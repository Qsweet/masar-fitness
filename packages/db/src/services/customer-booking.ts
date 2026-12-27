/**
 * الخدمة عند صاحبها (القرار 181): رصيده وصلاحيته وحجوزاته، والمواعيد التي يستطيع حجزها بسبب كل منع، والحجز
 * نفسه. الوصول بأحد إثباتين لا ثالث لهما: معرّف عميل من جلسة تحقق جوالها، أو رمز صفحة الطلب، وهو يفتح
 * حق ذلك الطلب وحده.
 */
import {
  DomainError,
  customerBookingFrom,
  decideBooking,
  entitlementStanding,
  err,
  isEntitlementStatus,
  ok,
  serviceValidUntil,
  type BookingStatus,
  type EntitlementStanding,
  type HoursSetting,
  type LocalizedText,
  type Result,
  type ServiceCategory,
  type ServicePackage,
} from "@masar/domain";
import type { Db } from "../client";
import type { Prisma } from "../generated/prisma/client";
import { bookServiceSlot, loadBookingHistory, slotFacts, type BookedSlot } from "./bookings";
import { categoryOf, packageOf } from "./entitlement-read";
import { loadVenueRules } from "./settings";

export type ServiceAccess =
  | { readonly kind: "customer"; readonly customerId: string }
  | { readonly kind: "order"; readonly publicToken: string };

/** المدفوع وحده: قبل الدفع لا حق يُعرض ولا يُحجز عليه. */
function ownedBy(access: ServiceAccess): Prisma.ServiceEntitlementWhereInput {
  const paid = { orderPaidAt: { not: null } };
  return access.kind === "customer"
    ? { ...paid, customerId: access.customerId }
    : { ...paid, order: { publicToken: access.publicToken } };
}

export interface CustomerServiceBooking {
  readonly id: string;
  readonly startsAt: Date;
  readonly endsAt: Date;
  readonly coach: LocalizedText;
  readonly status: BookingStatus;
}

export interface CustomerService extends EntitlementStanding {
  readonly id: string;
  readonly clubId: string;
  readonly reference: string;
  readonly name: LocalizedText;
  readonly category: ServiceCategory;
  readonly package: ServicePackage;
  readonly sessionMinutes: number;
  readonly validityDays: number;
  /** نهاية المدة المشتراة قبل أي تمديد من إلغاء النادي: بعدها حجز التعويض وحده. */
  readonly paidUntil: Date | null;
  readonly upcoming: readonly CustomerServiceBooking[];
  /** الأحدث أولًا: ما بدأ وقته، وما ألغاه النادي. */
  readonly past: readonly CustomerServiceBooking[];
}

const MAX_SERVICES = 20;

const SERVICE_INCLUDE = {
  order: { select: { reference: true } },
  orderItem: { select: { nameAr: true, nameEn: true } },
  bookings: {
    orderBy: { slot: { startsAt: "asc" } },
    select: {
      id: true,
      status: true,
      slot: {
        select: {
          startsAt: true,
          endsAt: true,
          coach: { select: { nameAr: true, nameEn: true } },
        },
      },
    },
  },
} as const satisfies Prisma.ServiceEntitlementInclude;

type ServiceRow = Prisma.ServiceEntitlementGetPayload<{ include: typeof SERVICE_INCLUDE }>;

function toBooking(row: ServiceRow["bookings"][number]): CustomerServiceBooking {
  const { startsAt, endsAt, coach } = row.slot;
  return {
    id: row.id,
    startsAt,
    endsAt,
    coach: { ar: coach.nameAr, en: coach.nameEn },
    // قيد القاعدة يحصر الحالة في قائمة المجال
    status: row.status as BookingStatus,
  };
}

function toService(row: ServiceRow, now: Date): CustomerService {
  if (!isEntitlementStatus(row.status)) {
    throw new DomainError("invariant", "service_entitlement.status_unknown");
  }
  const bookings = row.bookings.map(toBooking);
  const isUpcoming = (booking: CustomerServiceBooking) =>
    booking.status === "booked" && booking.endsAt.getTime() > now.getTime();
  const record = {
    status: row.status,
    category: categoryOf(row.category),
    package: packageOf(row),
    validUntil: row.validUntil,
    sessionsBooked: row.sessionsBooked,
    sessionsUsed: bookings.filter(({ status }) => status === "attended" || status === "no_show")
      .length,
  };
  return {
    id: row.id,
    clubId: row.clubId,
    reference: row.order.reference,
    name: { ar: row.orderItem.nameAr, en: row.orderItem.nameEn },
    category: record.category,
    package: record.package,
    sessionMinutes: row.sessionMinutes,
    validityDays: row.validityDays,
    paidUntil:
      row.orderPaidAt === null ? null : serviceValidUntil(row.orderPaidAt, row.validityDays),
    ...entitlementStanding(record, now),
    upcoming: bookings.filter(isUpcoming),
    past: bookings.filter((booking) => !isUpcoming(booking)).reverse(),
  };
}

/** خدمات العميل المدفوعة، أو خدمة الطلب المدفوع. الأحدث شراءً أولًا. */
export async function listCustomerServices(
  db: Db,
  access: ServiceAccess,
  now: Date,
): Promise<readonly CustomerService[]> {
  const rows = await db.serviceEntitlement.findMany({
    where: ownedBy(access),
    orderBy: [{ orderPaidAt: "desc" }, { id: "desc" }],
    take: MAX_SERVICES,
    include: SERVICE_INCLUDE,
  });
  return rows.map((row) => toService(row, now));
}

export interface OrderService {
  readonly category: ServiceCategory;
  /** ما اشتُري بلقطته. */
  readonly package: ServicePackage;
  readonly validityDays: number;
  /** لا يُذكر لأي منصة قياس. */
  readonly private: boolean;
}

/** خدمة الطلب، مدفوعًا أو معلّقًا، أو null لطلب بلا خدمة. */
export async function findOrderService(db: Db, orderId: string): Promise<OrderService | null> {
  const row = await db.serviceEntitlement.findFirst({
    where: { orderId },
    select: {
      category: true,
      sessionsTotal: true,
      sessionsFree: true,
      daysPerWeek: true,
      validityDays: true,
      private: true,
    },
  });
  return row === null
    ? null
    : {
        category: categoryOf(row.category),
        package: packageOf(row),
        validityDays: row.validityDays,
        private: row.private,
      };
}

export interface EntitlementSlot {
  readonly id: string;
  readonly startsAt: Date;
  readonly endsAt: Date;
  readonly seatsLeft: number;
  readonly coachId: string;
  readonly coach: LocalizedText;
  /** سبب منع الحجز على هذا الحق الآن، أو null حين يُحجز. */
  readonly refusal: string | null;
}

export interface EntitlementSlotsQuery {
  readonly access: ServiceAccess;
  readonly entitlementId: string;
  readonly facilityHours: HoursSetting;
  readonly now: Date;
}

/** شهر كامل لعشرة مدربين بمواعيد تلقائية ساعةً ساعة، وأكثر من حاجة نادٍ واحد: حد يمنع قراءة بلا نهاية. */
const MAX_SLOTS = 3000;

/** تعارض مع حجز على شراء آخر لا يُذكر لحامل رابط طلب: الرابط يفتح طلبه وحده. */
const HIDDEN_OVERLAP = "booking.not_bookable";

function visibleReason(reason: string, access: ServiceAccess): string {
  return reason === "booking.customer_overlap" && access.kind === "order" ? HIDDEN_OVERLAP : reason;
}

function findSlots(db: Db, category: string, clubId: string, from: Date, until: Date) {
  return db.serviceSlot.findMany({
    where: {
      clubId,
      category,
      status: "open",
      startsAt: { gte: from, lt: until },
      coach: { active: true },
    },
    orderBy: [{ startsAt: "asc" }, { id: "asc" }],
    take: MAX_SLOTS,
    include: { coach: { select: { nameAr: true, nameEn: true } } },
  });
}

/**
 * المواعيد من بعد مهلة الحجز حتى نهاية صلاحية الحق، ومنها المكتمل، بقرار الحجز نفسه لكل موعد. فارغة لحق غير موجود أو
 * ليس لصاحبه أو بلا صلاحية. قراءة بلا أقفال: السباق يُحسم في `bookServiceSlot`.
 */
export async function listEntitlementSlots(
  db: Db,
  query: EntitlementSlotsQuery,
): Promise<readonly EntitlementSlot[]> {
  const { access, now } = query;
  const entitlement = await db.serviceEntitlement.findFirst({
    where: { id: query.entitlementId, ...ownedBy(access) },
  });
  const until = entitlement?.validUntil ?? null;
  if (entitlement === null || until === null || until.getTime() <= now.getTime()) {
    return [];
  }
  const { category, clubId } = entitlement;
  const slots = await findSlots(db, category, clubId, customerBookingFrom(now), until);
  const venue = await loadVenueRules(db, clubId, query.facilityHours);
  const last = slots.at(-1)?.endsAt ?? now;
  const history = await loadBookingHistory(db, entitlement, { startsAt: now, endsAt: last });
  return slots.flatMap((slot) => {
    const facts = slotFacts(slot, venue);
    const decision = decideBooking({ ...history, slot: facts }, now);
    return facts.withinVenueHours
      ? [
          {
            id: slot.id,
            startsAt: slot.startsAt,
            endsAt: slot.endsAt,
            seatsLeft: Math.max(facts.capacity - facts.bookedCount, 0),
            coachId: slot.coachId,
            coach: { ar: slot.coach.nameAr, en: slot.coach.nameEn },
            refusal: decision.ok ? null : visibleReason(decision.error.reason, access),
          },
        ]
      : [];
  });
}

export interface BookOnceInput {
  readonly access: ServiceAccess;
  readonly entitlementId: string;
  readonly slotId: string;
  readonly facilityHours: HoursSetting;
  readonly now: Date;
}

/** حجز قائم على الموعد نفسه بالحق نفسه: الضغطة الثانية ترى حجزها لا رفضًا. */
async function liveBooking(db: Db, input: BookOnceInput): Promise<BookedSlot | null> {
  const row = await db.serviceBooking.findFirst({
    where: { entitlementId: input.entitlementId, slotId: input.slotId, status: "booked" },
    select: { id: true },
  });
  return row === null ? null : { bookingId: row.id };
}

/**
 * يحجز موعدًا لصاحب الحق بإثباته. حق غيره «غير موجود» بلا تفصيل. الإرسال المكرر يرجع الحجز نفسه، فلا
 * تُخصم جلستان ولا يرى العميل رفضًا بعد نجاح.
 */
export async function bookServiceSlotOnce(
  db: Db,
  input: BookOnceInput,
): Promise<Result<BookedSlot, DomainError>> {
  const { access } = input;
  const entitlement = await db.serviceEntitlement.findFirst({
    where: { id: input.entitlementId, ...ownedBy(access) },
    select: { clubId: true, customerId: true },
  });
  if (entitlement === null) {
    return err(new DomainError("not_found", "booking.entitlement_not_found"));
  }
  const slot = await db.serviceSlot.findFirst({
    where: { id: input.slotId, clubId: entitlement.clubId, coach: { active: true } },
    select: { startsAt: true },
  });
  if (slot === null) {
    return err(new DomainError("not_found", "booking.slot_not_found"));
  }
  // وقت الموعد لا يتغير بعد إنشائه، فلا حاجة إلى القفل هنا
  if (slot.startsAt.getTime() < customerBookingFrom(input.now).getTime()) {
    const mine = await liveBooking(db, input);
    return mine === null ? err(new DomainError("conflict", "booking.too_soon")) : ok(mine);
  }
  const booked = await bookServiceSlot(db, {
    clubId: entitlement.clubId,
    entitlementId: input.entitlementId,
    slotId: input.slotId,
    by: { kind: "customer", customerId: entitlement.customerId },
    facilityHours: input.facilityHours,
    now: input.now,
  });
  if (booked.ok) {
    return booked;
  }
  const existing = await liveBooking(db, input);
  return existing === null
    ? err(new DomainError(booked.error.code, visibleReason(booked.error.reason, access)))
    : ok(existing);
}
