import { describe, expect, it } from "vitest";
import {
  checkCoachException,
  checkWeeklyHours,
  decideSlot,
  isWithinAvailability,
  type CoachAvailability,
} from "./availability";
import {
  decideAttendance,
  decideBooking,
  decideBookingCancellation,
  type BookingFacts,
} from "./booking";
import { serviceValidUntil } from "./entitlement";

const PAID_AT = new Date("2027-01-10T09:00:00Z");
const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

function reason(result: { ok: true } | { ok: false; error: { reason: string } }): string | null {
  return result.ok ? null : result.error.reason;
}

describe("توفر المدرب", () => {
  /** الأحد 10 يناير 2027: 16:00-20:00 بتوقيت الرياض. */
  const AVAILABILITY: CoachAvailability = {
    hours: [{ weekday: 0, startMinute: 960, endMinute: 1200 }],
    exceptions: [],
  };
  const slot = (startUtc: string, minutes = 60) => {
    const startsAt = new Date(startUtc);
    return { startsAt, endsAt: new Date(startsAt.getTime() + minutes * 60_000) };
  };

  it("موعد داخل النافذة مقبول، وخارجها أو في يوم آخر مرفوض", () => {
    expect(isWithinAvailability(slot("2027-01-10T13:00:00Z"), AVAILABILITY)).toBe(true);
    expect(isWithinAvailability(slot("2027-01-10T16:00:00Z"), AVAILABILITY)).toBe(true);
    expect(isWithinAvailability(slot("2027-01-10T16:30:00Z"), AVAILABILITY)).toBe(false);
    expect(isWithinAvailability(slot("2027-01-10T12:30:00Z"), AVAILABILITY)).toBe(false);
    expect(isWithinAvailability(slot("2027-01-11T13:00:00Z"), AVAILABILITY)).toBe(false);
  });

  it("الغياب يغلب، والحضور الإضافي يفتح يومًا بلا ساعات", () => {
    const away: CoachAvailability = {
      ...AVAILABILITY,
      exceptions: [{ date: "2027-01-10", kind: "unavailable", window: null }],
    };
    expect(isWithinAvailability(slot("2027-01-10T13:00:00Z"), away)).toBe(false);
    const partial: CoachAvailability = {
      ...AVAILABILITY,
      exceptions: [
        { date: "2027-01-10", kind: "unavailable", window: { startMinute: 960, endMinute: 1020 } },
      ],
    };
    expect(isWithinAvailability(slot("2027-01-10T13:00:00Z"), partial)).toBe(false);
    expect(isWithinAvailability(slot("2027-01-10T14:00:00Z"), partial)).toBe(true);
    const extra: CoachAvailability = {
      hours: [],
      exceptions: [
        { date: "2027-01-11", kind: "available", window: { startMinute: 600, endMinute: 720 } },
      ],
    };
    expect(isWithinAvailability(slot("2027-01-11T07:00:00Z"), extra)).toBe(true);
    expect(isWithinAvailability(slot("2027-01-12T07:00:00Z"), extra)).toBe(false);
  });

  it("موعد يعبر منتصف الليل مرفوض، وينتهي عنده مقبول", () => {
    const late: CoachAvailability = {
      hours: [
        { weekday: 0, startMinute: 1320, endMinute: 1440 },
        { weekday: 1, startMinute: 0, endMinute: 120 },
      ],
      exceptions: [],
    };
    expect(isWithinAvailability(slot("2027-01-10T20:00:00Z"), late)).toBe(true);
    expect(isWithinAvailability(slot("2027-01-10T20:30:00Z"), late)).toBe(false);
  });

  it("إنشاء الموعد: مدرب مفعّل، وقت قادم داخل التوفر، وطاقة في حدودها", () => {
    const now = new Date("2027-01-09T00:00:00Z");
    const facts = {
      ...slot("2027-01-10T13:00:00Z"),
      coachActive: true,
      capacity: 4,
      availability: AVAILABILITY,
    };
    expect(decideSlot(facts, now)).toEqual({ ok: true, value: "create" });
    expect(reason(decideSlot({ ...facts, coachActive: false }, now))).toBe("slot.coach_inactive");
    expect(reason(decideSlot({ ...facts, capacity: 0 }, now))).toBe("slot.capacity_invalid");
    expect(reason(decideSlot({ ...facts, capacity: 201 }, now))).toBe("slot.capacity_invalid");
    expect(reason(decideSlot(facts, facts.startsAt))).toBe("slot.in_the_past");
    expect(reason(decideSlot({ ...facts, ...slot("2027-01-11T13:00:00Z") }, now))).toBe(
      "slot.outside_availability",
    );
  });

  it("الساعات الأسبوعية: نافذة خاطئة أو متداخلة مرفوضة", () => {
    expect(checkWeeklyHours(AVAILABILITY.hours).ok).toBe(true);
    const overlap = [...AVAILABILITY.hours, { weekday: 0, startMinute: 1140, endMinute: 1260 }];
    expect(reason(checkWeeklyHours(overlap))).toBe("coach_hours.overlap");
    const sameOtherDay = [...AVAILABILITY.hours, { weekday: 1, startMinute: 960, endMinute: 1200 }];
    expect(checkWeeklyHours(sameOtherDay).ok).toBe(true);
    for (const bad of [
      { weekday: 7, startMinute: 0, endMinute: 60 },
      { weekday: 1, startMinute: 60, endMinute: 60 },
      { weekday: 1, startMinute: 0, endMinute: 1441 },
    ]) {
      expect(reason(checkWeeklyHours([bad]))).toBe("coach_hours.window_invalid");
    }
  });

  it("الاستثناء: تاريخ أو نافذة خاطئة مرفوضان", () => {
    const window = { startMinute: 0, endMinute: 60 };
    expect(checkCoachException({ date: "2027-01-10", kind: "available", window }).ok).toBe(true);
    expect(
      reason(checkCoachException({ date: "10-01-2027", kind: "unavailable", window: null })),
    ).toBe("coach_exception.date_invalid");
    expect(
      reason(
        checkCoachException({
          date: "2027-01-10",
          kind: "available",
          window: { startMinute: 90, endMinute: 60 },
        }),
      ),
    ).toBe("coach_exception.window_invalid");
  });
});

describe("decideBooking", () => {
  const NOW = new Date("2027-01-10T10:00:00Z");
  const START = new Date("2027-01-12T13:00:00Z");
  const FACTS: BookingFacts = {
    entitlement: {
      status: "active",
      category: "swimming",
      package: { kind: "sessions", sessions: 6 },
      validUntil: serviceValidUntil(PAID_AT, 14),
      sessionsBooked: 0,
      paymentUnderReview: false,
    },
    slot: {
      status: "open",
      category: "swimming",
      startsAt: START,
      endsAt: new Date(START.getTime() + HOUR_MS),
      capacity: 4,
      bookedCount: 0,
    },
    entitlementBookingStarts: [],
    customerBookings: [],
  };
  const withEntitlement = (override: Partial<BookingFacts["entitlement"]>): BookingFacts => ({
    ...FACTS,
    entitlement: { ...FACTS.entitlement, ...override },
  });
  const withSlot = (override: Partial<BookingFacts["slot"]>): BookingFacts => ({
    ...FACTS,
    slot: { ...FACTS.slot, ...override },
  });

  it("حق سارٍ وموعد مفتوح قادم فيه مقعد ⇒ يُحجز", () => {
    expect(decideBooking(FACTS, NOW)).toEqual({ ok: true, value: "book" });
  });

  it.each([
    [withEntitlement({ status: "pending", validUntil: null }), "booking.entitlement_not_active"],
    [withEntitlement({ status: "closed" }), "booking.entitlement_not_active"],
    [withEntitlement({ validUntil: NOW }), "booking.entitlement_expired"],
    [withEntitlement({ paymentUnderReview: true }), "booking.payment_under_review"],
    [withEntitlement({ category: "rehab" }), "booking.category_mismatch"],
    [withEntitlement({ validUntil: START }), "booking.after_validity"],
    [withEntitlement({ sessionsBooked: 6 }), "booking.no_sessions_left"],
    [withSlot({ status: "cancelled" }), "booking.slot_not_open"],
    [withSlot({ startsAt: NOW }), "booking.slot_started"],
    [withSlot({ bookedCount: 4 }), "booking.slot_full"],
  ])("يرفض (%#) بسببه", (facts, expected) => {
    expect(reason(decideBooking(facts, NOW))).toBe(expected);
  });

  it("موعد يتقاطع مع حجز آخر للعميل مرفوض، والملاصق مقبول", () => {
    const other = (offsetMs: number) => ({
      startsAt: new Date(START.getTime() + offsetMs),
      endsAt: new Date(START.getTime() + offsetMs + HOUR_MS),
    });
    expect(reason(decideBooking({ ...FACTS, customerBookings: [other(HOUR_MS / 2)] }, NOW))).toBe(
      "booking.customer_overlap",
    );
    expect(decideBooking({ ...FACTS, customerBookings: [other(HOUR_MS)] }, NOW).ok).toBe(true);
  });

  it("باقة المدة: موعد واحد في اليوم، وأيام الأسبوع بعدد الباقة، والأسبوع من الأحد", () => {
    const period = withEntitlement({ package: { kind: "period", daysPerWeek: 2 } });
    const sameDay = [new Date("2027-01-12T06:00:00Z")];
    expect(reason(decideBooking({ ...period, entitlementBookingStarts: sameDay }, NOW))).toBe(
      "booking.daily_limit",
    );
    const twoThisWeek = [new Date("2027-01-10T06:00:00Z"), new Date("2027-01-11T06:00:00Z")];
    expect(reason(decideBooking({ ...period, entitlementBookingStarts: twoThisWeek }, NOW))).toBe(
      "booking.weekly_limit",
    );
    // السبت 9 يناير من الأسبوع السابق
    const acrossWeeks = [new Date("2027-01-09T06:00:00Z"), new Date("2027-01-11T06:00:00Z")];
    expect(decideBooking({ ...period, entitlementBookingStarts: acrossWeeks }, NOW).ok).toBe(true);
  });
});

describe("الإلغاء والحضور", () => {
  const START = new Date("2027-01-12T13:00:00Z");
  const booked = { status: "booked", slotStartsAt: START } as const;

  it("الموظف يلغي المحجوز في أي وقت، والملغى إعادة بلا كتابة", () => {
    const facts = { ...booked, cancelWindowMinutes: null };
    expect(decideBookingCancellation(facts, "staff", START)).toEqual({ ok: true, value: "apply" });
    expect(decideBookingCancellation({ ...facts, status: "cancelled" }, "customer", START)).toEqual(
      { ok: true, value: "replay" },
    );
    expect(
      reason(decideBookingCancellation({ ...facts, status: "attended" }, "staff", START)),
    ).toBe("booking.not_cancellable");
  });

  it("العميل: لا إلغاء ذاتي ما دامت المهلة غير محسومة", () => {
    const early = new Date(START.getTime() - 10 * DAY_MS);
    expect(
      reason(
        decideBookingCancellation({ ...booked, cancelWindowMinutes: null }, "customer", early),
      ),
    ).toBe("booking.cancel_policy_undecided");
  });

  it("العميل: يلغي حتى حدّ المهلة بالضبط، وبعده يُرفض", () => {
    const facts = { ...booked, cancelWindowMinutes: 120 };
    const deadline = new Date(START.getTime() - 2 * HOUR_MS);
    expect(decideBookingCancellation(facts, "customer", deadline).ok).toBe(true);
    expect(
      reason(decideBookingCancellation(facts, "customer", new Date(deadline.getTime() + 1))),
    ).toBe("booking.cancel_window_passed");
  });

  it("الحضور يُسجَّل بعد بدء الموعد، ويُصحَّح، ولا يُسجَّل على ملغى", () => {
    const before = new Date(START.getTime() - 1);
    expect(reason(decideAttendance(booked, "attended", before))).toBe("booking.not_started");
    expect(decideAttendance(booked, "no_show", START)).toEqual({ ok: true, value: "apply" });
    const attended = { ...booked, status: "attended" } as const;
    expect(decideAttendance(attended, "attended", START)).toEqual({ ok: true, value: "replay" });
    expect(decideAttendance(attended, "no_show", START)).toEqual({ ok: true, value: "apply" });
    expect(reason(decideAttendance({ ...booked, status: "cancelled" }, "attended", START))).toBe(
      "booking.cancelled",
    );
  });
});
