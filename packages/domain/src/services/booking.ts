/**
 * قرارات الحجز (القرار 173): متى يُحجز موعد على حق، ومتى يُلغى، ومتى يُسجَّل الحضور. القاعدة تسدّ السباق
 * بعدّاداتها ومحفّزاتها؛ هذه القرارات تعطي السبب المفهوم قبل الكتابة.
 */
import { DomainError } from "../errors";
import { err, ok, type Result } from "../result";
import { clubMoment, clubWeekStart, SERVICE_TIME_ZONE } from "./club-time";
import { entitlementState, type EntitlementStatus } from "./entitlement";
import type { ServiceCategory, ServicePackage } from "./offer";

const MS_PER_DAY = 86_400_000;

export const BOOKING_STATUSES = ["booked", "attended", "no_show", "cancelled"] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

/**
 * `staff`: استثناء يجريه موظف لحجز عميل (العميل نفسه لا يلغي حصة مؤكدة). `club` و`slot_cancelled`: تعذّرت
 * الحصة من جانب النادي. الأربعة تعيد الجلسة، وما كان من النادي يمدّ الصلاحية عند الحاجة.
 */
export const BOOKING_CANCEL_REASONS = [
  "staff",
  "club",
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
    /** نهاية المدة المشتراة قبل أي تمديد؛ ما بعدها أيام أضافها إلغاء النادي، للتعويض وحده. */
    readonly paidUntil: Date | null;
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
    /** داخل نافذة حصص الفئة وساعات المرفق المنشورة اليوم (قد تتغير بعد إنشاء الموعد). */
    readonly withinVenueHours: boolean;
  };
  /** أوقات بدء حجوزات الحق غير الملغاة. */
  readonly entitlementBookingStarts: readonly Date[];
  /** أوقات بدء حصص الحق التي ألغاها النادي (`club` و`slot_cancelled`): لكل منها حجز تعويضي واحد. */
  readonly clubCancelledStarts: readonly Date[];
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

const CUSTOMER_NOTICE_HOURS = 3;
const MS_PER_HOUR = 3_600_000;

/**
 * أقرب وقت يبدأ فيه موعد يحجزه العميل بنفسه (قرار المالك 194): ليعلم المدرب قبله. الموظف من اللوحة لا
 * يتقيد به، لأنه يكلم المدرب مباشرة.
 */
export function customerBookingFrom(now: Date): Date {
  return new Date(now.getTime() + CUSTOMER_NOTICE_HOURS * MS_PER_HOUR);
}

function checkSlot(facts: BookingFacts, now: Date): Result<true, DomainError> {
  const { slot } = facts;
  if (slot.status !== "open") {
    return refuse("booking.slot_not_open");
  }
  if (slot.startsAt.getTime() <= now.getTime()) {
    return refuse("booking.slot_started");
  }
  if (!slot.withinVenueHours) {
    return refuse("booking.outside_venue_hours");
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

/** المواعيد على جانبي نهاية المدة المشتراة، ومنها الموعد المطلوب. */
function splitByPaidEnd(facts: BookingFacts) {
  const end = facts.entitlement.paidUntil?.getTime() ?? Number.POSITIVE_INFINITY;
  const isPaid = (start: Date) => start.getTime() < end;
  const live = [...facts.entitlementBookingStarts, facts.slot.startsAt];
  return {
    live: live.filter(isPaid),
    /** في الأيام المضافة: كل حجز منها تعويض. */
    makeups: live.filter((start) => !isPaid(start)),
    /** إلغاء حجز تعويضي يعيد رصيده بخروجه من `makeups`، فلا يُعدّ رصيدًا ثانيًا. */
    cancelled: facts.clubCancelledStarts.filter(isPaid),
  };
}

type SplitStarts = ReturnType<typeof splitByPaidEnd>;

/**
 * باقة الأيام مع التعويض (قاعدة المالك: ما تعذّر على النادي يُعوَّض بموعد آخر). لكل أسبوع: ما فوق حد الباقة
 * زيادة، وما ألغاه النادي ولم يُحجز بدله في أسبوعه رصيد، وكل حجز بعد المدة المشتراة يستهلك رصيدًا (لا حد
 * أسبوعيًا جديدًا في الأيام المضافة). الحجز مسموح ما دام المستهلك حتى كل أسبوع لا يتجاوز الأرصدة حتى
 * الأسبوع نفسه، فلا يُستعمل التعويض مرتين ولا قبل أسبوع الإلغاء. المحفّز بالصيغة نفسها.
 */
function isWithinWeeklyLimit(starts: SplitStarts, daysPerWeek: number, timeZone: string): boolean {
  const weekOf = (start: Date) => clubWeekStart(start, timeZone);
  const live = starts.live.map(weekOf);
  const makeups = starts.makeups.map(weekOf);
  const cancelled = starts.cancelled.map(weekOf);
  const count = (weeks: readonly string[], week: string) =>
    weeks.filter((other) => other === week).length;
  let balance = 0;
  for (const week of [...new Set([...live, ...makeups, ...cancelled])].sort()) {
    const spare = daysPerWeek - count(live, week);
    balance += spare < 0 ? spare : Math.min(count(cancelled, week), spare);
    balance -= count(makeups, week);
    if (balance < 0) {
      return false;
    }
  }
  return true;
}

function checkAllowance(facts: BookingFacts, timeZone: string): Result<true, DomainError> {
  const { entitlement, slot, entitlementBookingStarts } = facts;
  const starts = splitByPaidEnd(facts);
  const isExtraDay = starts.makeups.includes(slot.startsAt);
  if (entitlement.package.kind === "sessions") {
    if (entitlement.sessionsBooked >= entitlement.package.sessions) {
      return refuse("booking.no_sessions_left");
    }
    return isExtraDay && starts.makeups.length > starts.cancelled.length
      ? refuse("booking.makeup_only")
      : ok(true);
  }
  const day = clubMoment(slot.startsAt, timeZone).date;
  if (entitlementBookingStarts.some((start) => clubMoment(start, timeZone).date === day)) {
    return refuse("booking.daily_limit");
  }
  if (isWithinWeeklyLimit(starts, entitlement.package.daysPerWeek, timeZone)) {
    return ok(true);
  }
  return refuse(isExtraDay ? "booking.makeup_only" : "booking.weekly_limit");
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

/** `apply`: ألغِ وأعد الجلسة والمقعد. `replay`: ملغى من قبل. */
export type BookingCancellationDecision = "apply" | "replay";

/**
 * إلغاء حجز (القرار 178). العميل لا يلغي حصة مؤكدة، فلا مسار له هنا: الإلغاء للموظف وحده، استثناءً مدقَّقًا
 * أو لأن النادي تعذّر عليه تقديم الحصة. ما سُجّل حضوره أو غيابه لا يُلغى.
 */
export function decideBookingCancellation(
  status: BookingStatus,
): Result<BookingCancellationDecision, DomainError> {
  if (status === "cancelled") {
    return ok("replay");
  }
  return status === "booked" ? ok("apply") : refuse("booking.not_cancellable");
}

/**
 * أيام تُضمن للعميل بعد حصة ألغاها النادي ليحجز بديلها. افتراض ينتظر المالك: أسبوع، وهو دورة باقة المدة.
 */
export const CLUB_CANCEL_REBOOK_DAYS = 7;

/** أدنى نهاية صلاحية يستحقها من أُلغيت حصته التي تبدأ في `slotStartsAt`. */
export function clubCancelValidityFloor(slotStartsAt: Date): Date {
  return new Date(slotStartsAt.getTime() + CLUB_CANCEL_REBOOK_DAYS * MS_PER_DAY);
}

/**
 * صلاحية الحق بعد إلغاء النادي لحصة: تبقى كما هي إن كان بعد الحصة أسبوع أو أكثر، وإلا تُمدّ إلى أسبوع بعد
 * وقتها. لا تقصر أبدًا.
 */
export function validityAfterClubCancellation(validUntil: Date, slotStartsAt: Date): Date {
  const floor = clubCancelValidityFloor(slotStartsAt);
  return floor.getTime() > validUntil.getTime() ? floor : validUntil;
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
