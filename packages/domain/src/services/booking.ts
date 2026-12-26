/**
 * قرارات الحجز (القرار 173): متى يُحجز موعد على حق، ومتى يُلغى، ومتى يُسجَّل الحضور. القاعدة تسدّ السباق
 * بعدّاداتها ومحفّزاتها؛ هذه القرارات تعطي السبب المفهوم قبل الكتابة.
 */
import { DomainError } from "../errors";
import { err, ok, type Result } from "../result";
import { clubMoment, clubWeekStart, SERVICE_TIME_ZONE } from "./club-time";
import { entitlementState, type EntitlementStatus } from "./entitlement";
import type { ServiceCategory, ServicePackage } from "./offer";

const MS_PER_MINUTE = 60_000;

export const BOOKING_STATUSES = ["booked", "attended", "no_show", "cancelled"] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export const BOOKING_CANCEL_REASONS = [
  "customer",
  "staff",
  "slot_cancelled",
  "entitlement_closed",
] as const;
export type BookingCancelReason = (typeof BOOKING_CANCEL_REASONS)[number];

export interface BookingFacts {
  readonly entitlement: {
    readonly status: EntitlementStatus;
    readonly category: ServiceCategory;
    readonly package: ServicePackage;
    readonly validUntil: Date | null;
    readonly sessionsBooked: number;
    /** على طلبه حادثة دفع معكوسة لم تُغلق: لا حجز جديد حتى تُحسم. */
    readonly paymentUnderReview: boolean;
  };
  readonly slot: {
    readonly status: "open" | "cancelled";
    readonly category: ServiceCategory;
    readonly startsAt: Date;
    readonly endsAt: Date;
    readonly capacity: number;
    readonly bookedCount: number;
  };
  /** أوقات بدء حجوزات الحق غير الملغاة (لباقة المدة: حدّ اليوم والأسبوع). */
  readonly entitlementBookingStarts: readonly Date[];
  /** حجوزات العميل غير الملغاة على كل حقوقه. */
  readonly customerBookings: readonly { readonly startsAt: Date; readonly endsAt: Date }[];
}

function refuse(reason: string): Result<never, DomainError> {
  return err(new DomainError("conflict", reason));
}

function checkEntitlement(facts: BookingFacts, now: Date): Result<true, DomainError> {
  const { entitlement, slot } = facts;
  const state = entitlementState(entitlement, now);
  if (state === "expired") {
    return refuse("booking.entitlement_expired");
  }
  if (state !== "active" || entitlement.validUntil === null) {
    return refuse("booking.entitlement_not_active");
  }
  if (entitlement.paymentUnderReview) {
    return refuse("booking.payment_under_review");
  }
  if (entitlement.category !== slot.category) {
    return refuse("booking.category_mismatch");
  }
  if (slot.startsAt.getTime() >= entitlement.validUntil.getTime()) {
    return refuse("booking.after_validity");
  }
  return ok(true);
}

function checkSlot(facts: BookingFacts, now: Date): Result<true, DomainError> {
  const { slot } = facts;
  if (slot.status !== "open") {
    return refuse("booking.slot_not_open");
  }
  if (slot.startsAt.getTime() <= now.getTime()) {
    return refuse("booking.slot_started");
  }
  if (slot.bookedCount >= slot.capacity) {
    return refuse("booking.slot_full");
  }
  const clash = facts.customerBookings.some(
    (other) =>
      other.startsAt.getTime() < slot.endsAt.getTime() &&
      slot.startsAt.getTime() < other.endsAt.getTime(),
  );
  return clash ? refuse("booking.customer_overlap") : ok(true);
}

function checkAllowance(facts: BookingFacts, timeZone: string): Result<true, DomainError> {
  const { entitlement, slot, entitlementBookingStarts } = facts;
  if (entitlement.package.kind === "sessions") {
    return entitlement.sessionsBooked >= entitlement.package.sessions
      ? refuse("booking.no_sessions_left")
      : ok(true);
  }
  const day = clubMoment(slot.startsAt, timeZone).date;
  if (entitlementBookingStarts.some((start) => clubMoment(start, timeZone).date === day)) {
    return refuse("booking.daily_limit");
  }
  const week = clubWeekStart(slot.startsAt, timeZone);
  const inWeek = entitlementBookingStarts.filter(
    (start) => clubWeekStart(start, timeZone) === week,
  ).length;
  return inWeek >= entitlement.package.daysPerWeek ? refuse("booking.weekly_limit") : ok(true);
}

/** هل يُحجز هذا الموعد على هذا الحق الآن؟ أول سبب رفض يُرجَع. */
export function decideBooking(
  facts: BookingFacts,
  now: Date,
  timeZone: string = SERVICE_TIME_ZONE,
): Result<"book", DomainError> {
  const entitlement = checkEntitlement(facts, now);
  if (!entitlement.ok) {
    return entitlement;
  }
  const slot = checkSlot(facts, now);
  if (!slot.ok) {
    return slot;
  }
  const allowance = checkAllowance(facts, timeZone);
  return allowance.ok ? ok("book") : allowance;
}

export interface CancellationFacts {
  readonly status: BookingStatus;
  readonly slotStartsAt: Date;
  /** مهلة إلغاء العميل قبل الموعد بالدقائق؛ null = لم يحسمها المالك. */
  readonly cancelWindowMinutes: number | null;
}

/** `apply`: ألغِ وأعد الجلسة والمقعد. `replay`: ملغى من قبل. */
export type BookingCancellationDecision = "apply" | "replay";

/**
 * إلغاء حجز. الموظف يلغي المحجوز في أي وقت. العميل يلغي قبل الموعد بالمهلة فقط، وما دام المالك لم يحسم
 * المهلة فلا إلغاء ذاتي له: لا تُفترض قاعدة لم تُقرَّر.
 */
export function decideBookingCancellation(
  facts: CancellationFacts,
  by: "customer" | "staff",
  now: Date,
): Result<BookingCancellationDecision, DomainError> {
  if (facts.status === "cancelled") {
    return ok("replay");
  }
  if (facts.status !== "booked") {
    return refuse("booking.not_cancellable");
  }
  if (by === "staff") {
    return ok("apply");
  }
  if (facts.cancelWindowMinutes === null) {
    return refuse("booking.cancel_policy_undecided");
  }
  const deadline = facts.slotStartsAt.getTime() - facts.cancelWindowMinutes * MS_PER_MINUTE;
  return now.getTime() <= deadline ? ok("apply") : refuse("booking.cancel_window_passed");
}

export type AttendanceMark = "attended" | "no_show";

/** تسجيل الحضور أو الغياب بعد بدء الموعد، وتصحيح بينهما. `replay`: مسجَّل كذلك من قبل. */
export function decideAttendance(
  facts: { readonly status: BookingStatus; readonly slotStartsAt: Date },
  mark: AttendanceMark,
  now: Date,
): Result<"apply" | "replay", DomainError> {
  if (facts.status === mark) {
    return ok("replay");
  }
  if (facts.status === "cancelled") {
    return refuse("booking.cancelled");
  }
  if (now.getTime() < facts.slotStartsAt.getTime()) {
    return refuse("booking.not_started");
  }
  return ok("apply");
}
