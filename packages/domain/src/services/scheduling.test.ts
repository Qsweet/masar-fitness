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
  CLUB_CANCEL_REBOOK_DAYS,
  decideBookingCancellation,
  validityAfterClubCancellation,
  type BookingFacts,
} from "./booking";
import { serviceValidUntil } from "./entitlement";
import { VENUE } from "./venue-fixtures";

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

  it("نافذة تعبر منتصف الليل (08:00-01:00): ذيلها بعد منتصف الليل من يوم بدايتها", () => {
    const late: CoachAvailability = {
      hours: [{ weekday: 0, startMinute: 480, endMinute: 1500 }],
      exceptions: [],
    };
    // الأحد 23:30-00:30، ثم الاثنين 00:00-01:00، ثم 00:30-01:30 (خارجها)، ثم الأحد 00:30 (ذيل السبت: لا نافذة)
    expect(isWithinAvailability(slot("2027-01-10T20:30:00Z"), late)).toBe(true);
    expect(isWithinAvailability(slot("2027-01-10T21:00:00Z"), late)).toBe(true);
    expect(isWithinAvailability(slot("2027-01-10T21:30:00Z"), late)).toBe(false);
    expect(isWithinAvailability(slot("2027-01-09T21:30:00Z"), late)).toBe(false);
    const dayOff: CoachAvailability = {
      ...late,
      exceptions: [{ date: "2027-01-10", kind: "unavailable", window: null }],
    };
    expect(isWithinAvailability(slot("2027-01-10T21:00:00Z"), dayOff)).toBe(false);
    const mondayMorningOff: CoachAvailability = {
      ...late,
      exceptions: [
        { date: "2027-01-11", kind: "unavailable", window: { startMinute: 0, endMinute: 120 } },
      ],
    };
    expect(isWithinAvailability(slot("2027-01-10T21:00:00Z"), mondayMorningOff)).toBe(false);
    expect(isWithinAvailability(slot("2027-01-10T19:00:00Z"), mondayMorningOff)).toBe(true);
  });

  it("الساعات الأسبوعية العابرة: حدودها وتداخلها مع اليوم التالي", () => {
    const sunday = { weekday: 0, startMinute: 480, endMinute: 1500 };
    expect(checkWeeklyHours([sunday, { weekday: 1, startMinute: 60, endMinute: 480 }]).ok).toBe(
      true,
    );
    const clash = [sunday, { weekday: 1, startMinute: 0, endMinute: 120 }];
    expect(reason(checkWeeklyHours(clash))).toBe("coach_hours.overlap");
    const wrap = [
      { weekday: 6, startMinute: 480, endMinute: 1500 },
      { weekday: 0, startMinute: 0, endMinute: 30 },
    ];
    expect(reason(checkWeeklyHours(wrap))).toBe("coach_hours.overlap");
    const tooLong = [{ weekday: 0, startMinute: 480, endMinute: 1921 }];
    expect(reason(checkWeeklyHours(tooLong))).toBe("coach_hours.window_invalid");
  });

  it("إنشاء الموعد: مدرب مفعّل، وقت قادم داخل التوفر، وطاقة في حدودها", () => {
    const now = new Date("2027-01-09T00:00:00Z");
    const facts = {
      ...slot("2027-01-10T13:00:00Z"),
      category: "personal_training" as const,
      venue: VENUE,
      coachActive: true,
      capacity: 4,
      availability: AVAILABILITY,
    };
    expect(decideSlot(facts, now)).toEqual({ ok: true, value: "create" });
    expect(reason(decideSlot({ ...facts, coachActive: false }, now))).toBe("slot.coach_inactive");
    expect(reason(decideSlot({ ...facts, capacity: 0 }, now))).toBe("slot.capacity_invalid");
    expect(decideSlot({ ...facts, capacity: 35 }, now).ok).toBe(true);
    expect(reason(decideSlot({ ...facts, capacity: 36 }, now))).toBe("slot.capacity_invalid");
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
      paidUntil: serviceValidUntil(PAID_AT, 14),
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
      withinVenueHours: true,
    },
    entitlementBookingStarts: [],
    clubCancelledStarts: [],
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
    [withSlot({ bookedCount: 4 }), "booking.slot_full"],
    [withSlot({ withinVenueHours: false }), "booking.outside_venue_hours"],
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

  it("حصة ألغاها النادي في أسبوع سابق: حجز واحد فوق الحد، ولا ينفع إلغاء أسبوع لاحق", () => {
    const period = withEntitlement({ package: { kind: "period", daysPerWeek: 2 } });
    const entitlementBookingStarts = [
      new Date("2027-01-05T06:00:00Z"),
      new Date("2027-01-10T06:00:00Z"),
      new Date("2027-01-11T06:00:00Z"),
    ];
    const decide = (cancelled: string, more: Date[] = []) =>
      decideBooking(
        {
          ...period,
          entitlementBookingStarts: [...entitlementBookingStarts, ...more],
          clubCancelledStarts: [new Date(cancelled)],
        },
        NOW,
      );
    const before = "2027-01-04T06:00:00Z";
    expect(decide(before).ok).toBe(true);
    expect(reason(decide("2027-01-18T06:00:00Z"))).toBe("booking.weekly_limit");
    // عُوّض في أسبوع الإلغاء نفسه، أو استُعمل التعويض من قبل
    expect(reason(decide(before, [new Date("2027-01-06T06:00:00Z")]))).toBe("booking.weekly_limit");
    expect(reason(decide(before, [new Date("2027-01-14T06:00:00Z")]))).toBe("booking.weekly_limit");
  });
});

describe("الإلغاء والحضور", () => {
  const START = new Date("2027-01-12T13:00:00Z");
  const booked = { status: "booked", slotStartsAt: START } as const;

  it("الإلغاء للموظف وحده: المحجوز يُلغى، والملغى إعادة، وما سُجّل حضوره لا يُلغى", () => {
    expect(decideBookingCancellation("booked")).toEqual({ ok: true, value: "apply" });
    expect(decideBookingCancellation("cancelled")).toEqual({ ok: true, value: "replay" });
    expect(reason(decideBookingCancellation("attended"))).toBe("booking.not_cancellable");
    expect(reason(decideBookingCancellation("no_show"))).toBe("booking.not_cancellable");
  });

  it("إلغاء النادي يضمن أسبوعًا بعد الحصة الملغاة، ولا يقصّر صلاحية أطول", () => {
    const near = new Date(START.getTime() + DAY_MS);
    expect(validityAfterClubCancellation(near, START).getTime()).toBe(
      START.getTime() + CLUB_CANCEL_REBOOK_DAYS * DAY_MS,
    );
    const far = new Date(START.getTime() + 30 * DAY_MS);
    expect(validityAfterClubCancellation(far, START)).toBe(far);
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
