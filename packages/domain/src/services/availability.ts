/**
 * توفر المدرب (القراران 173 و174): ساعات أسبوعية بتوقيت النادي، واستثناءات ليوم بعينه. النافذة قد تعبر
 * منتصف الليل (08:00-01:00): نهايتها بدقائق يوم بدايتها، فتتجاوز 1440. الموعد يُنشأ داخل نافذة متاحة فقط.
 */
import { DomainError } from "../errors";
import { err, ok, type Result } from "../result";
import { MINUTES_PER_DAY, SERVICE_TIME_ZONE, isWeekday } from "./club-time";
import type { ServiceCategory } from "./offer";
import { isWithinVenueHours, type VenueRules } from "./venue-hours";
import { covers, isMinuteWindow, overlaps, slotAnchors, type MinuteWindow } from "./minute-window";

export type { MinuteWindow } from "./minute-window";

export interface WeeklyWindow extends MinuteWindow {
  /** 0 = الأحد ... 6 = السبت. */
  readonly weekday: number;
}

/** غياب اليوم كله (`window` فارغة) أو نافذة منه، أو حضور إضافي في نافذة. */
export type CoachException =
  | { readonly date: string; readonly kind: "unavailable"; readonly window: MinuteWindow | null }
  | { readonly date: string; readonly kind: "available"; readonly window: MinuteWindow };

export const MAX_WEEKLY_WINDOWS = 42;

const DAYS_PER_WEEK = 7;
const MINUTES_PER_WEEK = DAYS_PER_WEEK * MINUTES_PER_DAY;

/** نافذتان أسبوعيتان تتداخلان؟ على دقائق الأسبوع، ومنها ذيل السبت العابر إلى الأحد. */
function weeklyOverlap(a: WeeklyWindow, b: WeeklyWindow): boolean {
  const shift = (window: WeeklyWindow, by: number): MinuteWindow => ({
    startMinute: window.weekday * MINUTES_PER_DAY + window.startMinute + by,
    endMinute: window.weekday * MINUTES_PER_DAY + window.endMinute + by,
  });
  const base = shift(a, 0);
  return [-MINUTES_PER_WEEK, 0, MINUTES_PER_WEEK].some((by) => overlaps(base, shift(b, by)));
}

/** الساعات الأسبوعية كاملة: كل نافذة صحيحة، ولا تتداخل نافذتان ولو عبرت إحداهما إلى اليوم التالي. */
export function checkWeeklyHours(
  windows: readonly WeeklyWindow[],
): Result<readonly WeeklyWindow[], DomainError> {
  if (windows.length > MAX_WEEKLY_WINDOWS) {
    return err(new DomainError("validation", "coach_hours.too_many"));
  }
  if (windows.some((window) => !isWeekday(window.weekday) || !isMinuteWindow(window))) {
    return err(new DomainError("validation", "coach_hours.window_invalid"));
  }
  const clash = windows.some((a, index) =>
    windows.slice(index + 1).some((b) => weeklyOverlap(a, b)),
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
  if (exception.window !== null && !isMinuteWindow(exception.window)) {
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

/**
 * هل يقع الموعد كله داخل توفر المدرب؟ يُقرأ الموعد على يومه وعلى اليوم السابق (ذيل نافذة عبرت منتصف
 * الليل). الغياب يغلب: نافذة غياب تقاطعه ترفضه، وغياب اليوم كله يُسقط نوافذ ذلك اليوم مع ذيلها.
 */
export function isWithinAvailability(
  slot: SlotTime,
  availability: CoachAvailability,
  timeZone: string = SERVICE_TIME_ZONE,
): boolean {
  const anchors = slotAnchors(slot, timeZone).map((anchor) => ({
    anchor,
    exceptions: availability.exceptions.filter((exception) => exception.date === anchor.date),
  }));
  const away = anchors.some(({ anchor, exceptions }) =>
    exceptions.some(
      (exception) =>
        exception.kind === "unavailable" &&
        exception.window !== null &&
        overlaps(exception.window, anchor),
    ),
  );
  if (away) {
    return false;
  }
  return anchors.some(({ anchor, exceptions }) => {
    const dayOff = exceptions.some(
      (exception) => exception.kind === "unavailable" && exception.window === null,
    );
    if (dayOff) {
      return false;
    }
    return (
      exceptions.some(
        (exception) => exception.kind === "available" && covers(exception.window, anchor),
      ) ||
      availability.hours.some((hours) => hours.weekday === anchor.weekday && covers(hours, anchor))
    );
  });
}

/** سقف النظام للحصة (القرار 174). الطاقة يحددها المشغّل لكل موعد، ولا قيمة افتراضية. */
export const SLOT_CAPACITY_MAX = 35;

export interface SlotDraftFacts extends SlotTime {
  readonly category: ServiceCategory;
  readonly venue: VenueRules;
  readonly coachActive: boolean;
  readonly capacity: number;
  readonly availability: CoachAvailability;
}

/**
 * هل يُنشأ هذا الموعد؟ مدرب مفعّل، وقت قادم داخل توفره وداخل نافذة حصص الفئة وساعات المرفق المنشورة، وطاقة
 * في حدودها. تداخل مواعيده يرفضه محفّز القاعدة.
 */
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
  if (!isWithinVenueHours(facts, facts.venue, timeZone)) {
    return err(new DomainError("conflict", "slot.outside_venue_hours"));
  }
  return isWithinAvailability(facts, facts.availability, timeZone)
    ? ok("create")
    : err(new DomainError("conflict", "slot.outside_availability"));
}
