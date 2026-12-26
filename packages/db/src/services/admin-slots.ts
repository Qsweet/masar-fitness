/** قراءة الجدول والحجوزات للوحة (القرار 179)، داخل نادي الموظف. الجوال يخرج كاملًا ويقنّعه الويب. */
import {
  BOOKING_STATUSES,
  DomainError,
  entitlementStanding,
  isEntitlementStatus,
  type BookingStatus,
  type LocalizedText,
  type ServiceCategory,
} from "@masar/domain";
import type { Db } from "../client";
import { NO_EMAIL_REASON } from "../messaging/cancellation-queue";
import {
  MESSAGE_SELECT,
  messageStateOf,
  type OrderMessageState,
  type StoredMessage,
} from "../messaging/read-messages";
import { categoryOf, packageOf } from "./entitlement-read";

export interface AdminBooking {
  readonly id: string;
  readonly orderId: string;
  readonly customerName: string;
  readonly customerPhoneE164: string;
  readonly status: BookingStatus;
  /** رسالة إلغاء النادي لهذا الحجز؛ null لحجز لم يلغه النادي أو أُلغي قبل القرار 182. */
  readonly email: CancellationEmailState | null;
}

/** حالة الرسالة كما يراها الموظف: `no_email` = لا بريد في طلبه، و`retrying` = فشلت محاولة وتُعاد. */
export type CancellationEmailState = OrderMessageState | "no_email" | "retrying";

function emailState(row: StoredMessage): CancellationEmailState {
  if (row.lastReason === NO_EMAIL_REASON) {
    return NO_EMAIL_REASON;
  }
  const state = messageStateOf(row);
  return state === "pending" && row.attempts > 0 ? "retrying" : state;
}

export interface AdminSlot {
  readonly id: string;
  readonly category: ServiceCategory;
  readonly startsAt: Date;
  readonly endsAt: Date;
  readonly capacity: number;
  readonly bookedCount: number;
  readonly open: boolean;
  readonly coach: { readonly id: string; readonly name: LocalizedText };
}

export interface AdminSlotDetail extends AdminSlot {
  /** كل الحجوزات بترتيب إنشائها، ومنها الملغى. */
  readonly bookings: readonly AdminBooking[];
}

export interface SlotRange {
  readonly clubId: string;
  readonly from: Date;
  readonly until: Date;
}

/** أسبوع مزدحم لعشرات المدربين لا يبلغه؛ حد يمنع قراءة بلا نهاية. */
const MAX_SLOTS = 1000;

const COACH = { select: { id: true, nameAr: true, nameEn: true } } as const;

interface SlotRow {
  readonly id: string;
  readonly category: string;
  readonly startsAt: Date;
  readonly endsAt: Date;
  readonly capacity: number;
  readonly bookedCount: number;
  readonly status: string;
  readonly coach: { readonly id: string; readonly nameAr: string; readonly nameEn: string };
}

function slotOf(row: SlotRow): AdminSlot {
  return {
    id: row.id,
    category: categoryOf(row.category),
    startsAt: row.startsAt,
    endsAt: row.endsAt,
    capacity: row.capacity,
    bookedCount: row.bookedCount,
    open: row.status === "open",
    coach: { id: row.coach.id, name: { ar: row.coach.nameAr, en: row.coach.nameEn } },
  };
}

function bookingStatus(value: string): BookingStatus {
  const status = BOOKING_STATUSES.find((known) => known === value);
  if (status === undefined) {
    throw new DomainError("invariant", "booking.status_unknown");
  }
  return status;
}

/** مواعيد مدة، ومنها الملغاة، بترتيب الوقت. */
export async function listServiceSlots(db: Db, range: SlotRange): Promise<AdminSlot[]> {
  const rows = await db.serviceSlot.findMany({
    where: { clubId: range.clubId, startsAt: { gte: range.from, lt: range.until } },
    orderBy: [{ startsAt: "asc" }, { id: "asc" }],
    take: MAX_SLOTS,
    include: { coach: COACH },
  });
  return rows.map(slotOf);
}

const BOOKING_SELECT = {
  select: {
    id: true,
    status: true,
    cancellationEmail: { select: MESSAGE_SELECT },
    entitlement: {
      select: {
        orderId: true,
        order: { select: { customerName: true, customer: { select: { phoneE164: true } } } },
      },
    },
  },
} as const;

async function loadWithBookings(
  db: Db,
  where: { clubId: string; id?: string; startsAt?: { gte: Date; lt: Date } },
): Promise<AdminSlotDetail[]> {
  const rows = await db.serviceSlot.findMany({
    where,
    orderBy: [{ startsAt: "asc" }, { id: "asc" }],
    take: MAX_SLOTS,
    include: {
      coach: COACH,
      bookings: { ...BOOKING_SELECT, orderBy: [{ createdAt: "asc" }, { id: "asc" }] },
    },
  });
  return rows.map((row) => ({
    ...slotOf(row),
    bookings: row.bookings.map((booking) => ({
      id: booking.id,
      orderId: booking.entitlement.orderId,
      customerName: booking.entitlement.order.customerName,
      customerPhoneE164: booking.entitlement.order.customer.phoneE164,
      status: bookingStatus(booking.status),
      email: booking.cancellationEmail === null ? null : emailState(booking.cancellationEmail),
    })),
  }));
}

/** مواعيد يوم بحجوزاتها. */
export function listSlotBookings(db: Db, range: SlotRange): Promise<AdminSlotDetail[]> {
  return loadWithBookings(db, {
    clubId: range.clubId,
    startsAt: { gte: range.from, lt: range.until },
  });
}

export async function getServiceSlot(
  db: Db,
  clubId: string,
  id: string,
): Promise<AdminSlotDetail | null> {
  return (await loadWithBookings(db, { clubId, id }))[0] ?? null;
}

export interface BookableCustomer {
  readonly entitlementId: string;
  readonly customerName: string;
  readonly customerPhoneE164: string;
  readonly validUntil: Date;
  /** null لباقة مدة: لا عدد جلسات لها. */
  readonly sessionsRemaining: number | null;
}

const MAX_CUSTOMERS = 500;

/**
 * من يستطيع الموظف حجز هذا الموعد له: حق مفعّل من الفئة نفسها، صلاحيته تشمل الموعد، وفيه جلسة باقية، ولا
 * حجز حي لصاحبه في الموعد. القرار النهائي في `bookServiceSlot` تحت الأقفال.
 */
export async function listBookableCustomers(
  db: Db,
  input: { readonly clubId: string; readonly slotId: string; readonly now: Date },
): Promise<BookableCustomer[]> {
  const slot = await getServiceSlot(db, input.clubId, input.slotId);
  if (!slot?.open) {
    return [];
  }
  const seated = await db.serviceBooking.findMany({
    where: { slotId: slot.id, status: { not: "cancelled" } },
    select: { customerId: true },
  });
  const rows = await db.serviceEntitlement.findMany({
    where: {
      clubId: input.clubId,
      category: slot.category,
      status: "active",
      validUntil: { gt: slot.startsAt },
      customerId: { notIn: seated.map((booking) => booking.customerId) },
    },
    orderBy: [{ order: { customerName: "asc" } }, { id: "asc" }],
    take: MAX_CUSTOMERS,
    include: {
      order: { select: { customerName: true, customer: { select: { phoneE164: true } } } },
    },
  });
  return rows.flatMap((row) => {
    if (!isEntitlementStatus(row.status) || row.validUntil === null) {
      return [];
    }
    const { sessionsRemaining } = entitlementStanding(
      {
        status: row.status,
        category: slot.category,
        package: packageOf(row),
        validUntil: row.validUntil,
        sessionsBooked: row.sessionsBooked,
        sessionsUsed: 0,
      },
      input.now,
    );
    return sessionsRemaining === 0
      ? []
      : [
          {
            entitlementId: row.id,
            customerName: row.order.customerName,
            customerPhoneE164: row.order.customer.phoneE164,
            validUntil: row.validUntil,
            sessionsRemaining,
          },
        ];
  });
}
