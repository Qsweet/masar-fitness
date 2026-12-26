/**
 * توفر المدرب (القرار 173): ساعات أسبوعية بتوقيت النادي، واستثناءات ليوم بعينه. الموعد يُنشأ داخل نافذة
 * متاحة فقط، ولا يعبر منتصف الليل.
 */
import { DomainError } from "../errors";
import { err, ok, type Result } from "../result";
import { MINUTES_PER_DAY, SERVICE_TIME_ZONE, clubMoment, isWeekday } from "./club-time";

export interface MinuteWindow {
  readonly startMinute: number;
  readonly endMinute: number;
}

export interface WeeklyWindow extends MinuteWindow {
  /** 0 = الأحد ... 6 = السبت. */
  readonly weekday: number;
}

/** غياب اليوم كله (`window` فارغة) أو نافذة منه، أو حضور إضافي في نافذة. */
export type CoachException =
  | { readonly date: string; readonly kind: "unavailable"; readonly window: MinuteWindow | null }
  | { readonly date: string; readonly kind: "available"; readonly window: MinuteWindow };

export const MAX_WEEKLY_WINDOWS = 42;

function isWindow(window: MinuteWindow): boolean {
  const { startMinute, endMinute } = window;
  return (
    Number.isInteger(startMinute) &&
    Number.isInteger(endMinute) &&
    startMinute >= 0 &&
    startMinute < endMinute &&
    endMinute <= MINUTES_PER_DAY
  );
}

function overlaps(a: MinuteWindow, b: MinuteWindow): boolean {
  return a.startMinute < b.endMinute && b.startMinute < a.endMinute;
}

function covers(outer: MinuteWindow, inner: MinuteWindow): boolean {
  return outer.startMinute <= inner.startMinute && inner.endMinute <= outer.endMinute;
}

/** الساعات الأسبوعية كاملة: كل نافذة صحيحة، ولا تتداخل نافذتان في اليوم نفسه. */
export function checkWeeklyHours(
  windows: readonly WeeklyWindow[],
): Result<readonly WeeklyWindow[], DomainError> {
  if (windows.length > MAX_WEEKLY_WINDOWS) {
    return err(new DomainError("validation", "coach_hours.too_many"));
  }
  if (windows.some((window) => !isWeekday(window.weekday) || !isWindow(window))) {
    return err(new DomainError("validation", "coach_hours.window_invalid"));
  }
  const clash = windows.some((a, index) =>
    windows.slice(index + 1).some((b) => a.weekday === b.weekday && overlaps(a, b)),
  );
  return clash ? err(new DomainError("validation", "coach_hours.overlap")) : ok(windows);
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function checkCoachException(
  exception: CoachException,
): Result<CoachException, DomainError> {
  const parsed = ISO_DATE.test(exception.date) ? new Date(`${exception.date}T00:00:00Z`) : null;
  if (parsed === null || Number.isNaN(parsed.getTime())) {
    return err(new DomainError("validation", "coach_exception.date_invalid"));
  }
  if (exception.window !== null && !isWindow(exception.window)) {
    return err(new DomainError("validation", "coach_exception.window_invalid"));
  }
  return ok(exception);
}

export interface CoachAvailability {
  readonly hours: readonly WeeklyWindow[];
  readonly exceptions: readonly CoachException[];
}

export interface SlotTime {
  readonly startsAt: Date;
  readonly endsAt: Date;
}

/** نافذة الموعد على ساعة النادي، أو null إن عبر منتصف الليل أو لم يكن له طول. */
function slotWindow(slot: SlotTime, timeZone: string) {
  const start = clubMoment(slot.startsAt, timeZone);
  const end = clubMoment(slot.endsAt, timeZone);
  const lastMs = slot.endsAt.getTime() - 1;
  if (slot.endsAt.getTime() <= slot.startsAt.getTime()) {
    return null;
  }
  // النهاية عند منتصف الليل بالضبط تُقرأ دقيقة 1440 من يوم البداية
  const sameDay = clubMoment(new Date(lastMs), timeZone).date === start.date;
  if (!sameDay) {
    return null;
  }
  const endMinute = end.date === start.date ? end.minuteOfDay : MINUTES_PER_DAY;
  return { date: start.date, weekday: start.weekday, startMinute: start.minuteOfDay, endMinute };
}

/**
 * هل يقع الموعد كله داخل توفر المدرب؟ الغياب يغلب: أي تقاطع مع غياب يرفض الموعد، ثم يكفي أن تحتويه
 * نافذة أسبوعية أو نافذة حضور إضافي في يومه.
 */
export function isWithinAvailability(
  slot: SlotTime,
  availability: CoachAvailability,
  timeZone: string = SERVICE_TIME_ZONE,
): boolean {
  const window = slotWindow(slot, timeZone);
  if (window === null) {
    return false;
  }
  const today = availability.exceptions.filter((exception) => exception.date === window.date);
  const away = today.some(
    (exception) =>
      exception.kind === "unavailable" &&
      (exception.window === null || overlaps(exception.window, window)),
  );
  if (away) {
    return false;
  }
  const extra = today.some(
    (exception) => exception.kind === "available" && covers(exception.window, window),
  );
  return (
    extra ||
    availability.hours.some((hours) => hours.weekday === window.weekday && covers(hours, window))
  );
}

export const SLOT_CAPACITY_MAX = 200;

export interface SlotDraftFacts extends SlotTime {
  readonly coachActive: boolean;
  readonly capacity: number;
  readonly availability: CoachAvailability;
}

/** هل يُنشأ هذا الموعد؟ مدرب مفعّل، وقت قادم داخل توفره، وطاقة في حدودها. تداخل مواعيده يرفضه محفّز القاعدة. */
export function decideSlot(
  facts: SlotDraftFacts,
  now: Date,
  timeZone: string = SERVICE_TIME_ZONE,
): Result<"create", DomainError> {
  if (!facts.coachActive) {
    return err(new DomainError("conflict", "slot.coach_inactive"));
  }
  if (
    !Number.isInteger(facts.capacity) ||
    facts.capacity < 1 ||
    facts.capacity > SLOT_CAPACITY_MAX
  ) {
    return err(new DomainError("validation", "slot.capacity_invalid", { field: "capacity" }));
  }
  if (facts.startsAt.getTime() <= now.getTime()) {
    return err(new DomainError("validation", "slot.in_the_past", { field: "startsAt" }));
  }
  return isWithinAvailability(facts, facts.availability, timeZone)
    ? ok("create")
    : err(new DomainError("conflict", "slot.outside_availability"));
}
