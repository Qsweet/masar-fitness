import { describe, expect, it } from "vitest";
import { decideBooking, type BookingFacts } from "./booking";
import type { ServicePackage } from "./offer";

/** القرار 178: الأيام التي يضيفها إلغاء النادي للحجز التعويضي وحده. الأسبوع يبدأ الأحد بتوقيت الرياض. */
const HOUR_MS = 3_600_000;
const NOW = new Date("2027-02-01T06:00:00Z");
/** نهاية المدة المشتراة: الأحد 7 فبراير 09:00 بتوقيت الرياض، ومُدّت بعدها أسبوعًا. */
const PAID_UNTIL = new Date("2027-02-07T06:00:00Z");
const EXTENDED = new Date("2027-02-14T06:00:00Z");
const THREE_DAYS: ServicePackage = { kind: "period", daysPerWeek: 3 };
const SESSIONS: ServicePackage = { kind: "sessions", sessions: 10 };

/** الساعة 12 ظهرًا بتوقيت الرياض من يوم في فبراير 2027. */
function noon(day: number): Date {
  return new Date(Date.UTC(2027, 1, day, 9));
}

function book(
  pkg: ServicePackage,
  day: number,
  booked: readonly number[],
  cancelled: readonly number[],
): string {
  const facts: BookingFacts = {
    entitlement: {
      status: "active",
      category: "swimming",
      package: pkg,
      validUntil: EXTENDED,
      paidUntil: PAID_UNTIL,
      sessionsBooked: booked.length,
      paymentUnderReview: false,
    },
    slot: {
      status: "open",
      category: "swimming",
      startsAt: noon(day),
      endsAt: new Date(noon(day).getTime() + HOUR_MS),
      capacity: 4,
      bookedCount: 0,
      withinVenueHours: true,
    },
    entitlementBookingStarts: booked.map(noon),
    clubCancelledStarts: cancelled.map(noon),
    customerBookings: [],
  };
  const decision = decideBooking(facts, NOW);
  return decision.ok ? "book" : decision.error.reason;
}

describe("الأيام المضافة بإلغاء النادي", () => {
  it("باقة 3 أيام أُلغيت لها حصة في آخر أسبوع: بديل واحد، لا أسبوع جديد", () => {
    expect(book(THREE_DAYS, 8, [2, 3], [4])).toBe("book");
    expect(book(THREE_DAYS, 9, [2, 3, 8], [4])).toBe("booking.makeup_only");
    expect(book(THREE_DAYS, 9, [2, 3], [])).toBe("booking.makeup_only");
  });

  it("البديل في الأيام المضافة يستهلك مقعد الحصة الملغاة في أسبوعها أيضًا", () => {
    expect(book(THREE_DAYS, 5, [2, 3, 8], [4])).toBe("booking.weekly_limit");
    expect(book(THREE_DAYS, 8, [2, 3, 5], [4])).toBe("booking.makeup_only");
  });

  it("إلغاء النادي للبديل نفسه يعيده مرة واحدة", () => {
    expect(book(THREE_DAYS, 9, [2, 3], [4, 8])).toBe("book");
    expect(book(THREE_DAYS, 10, [2, 3, 9], [4, 8])).toBe("booking.makeup_only");
  });

  it("باقة الجلسات: بعدد ما ألغاه النادي ولو بقيت جلسات، والمدة المشتراة كما هي", () => {
    expect(book(SESSIONS, 8, [2], [4])).toBe("book");
    expect(book(SESSIONS, 9, [2, 8], [4])).toBe("booking.makeup_only");
    expect(book(SESSIONS, 9, [2], [4, 8])).toBe("book");
    expect(book(SESSIONS, 6, [2, 8], [4])).toBe("book");
  });
});
