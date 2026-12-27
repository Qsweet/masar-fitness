import type { CustomerService, EntitlementSlot } from "@masar/db";
import { describe, expect, it } from "vitest";
import { bookingHref, bookingProblem, parseBookingQuery } from "@/config/service-booking";
import { servicesAr } from "@/i18n/dictionaries/services-ar";
import { toServicesView } from "./booking-view";

const NOW = new Date("2027-03-07T09:00:00Z");
const COACH = { ar: "مدرب تجريبي", en: "Test coach" };
const { booking: text } = servicesAr;

function service(over: Partial<CustomerService> = {}): CustomerService {
  return {
    id: "e1",
    clubId: "c",
    reference: "M-1",
    name: { ar: "باقة تجريبية", en: "Test package" },
    category: "swimming",
    package: { kind: "sessions", sessions: 6 },
    sessionMinutes: 45,
    validityDays: 14,
    state: "active",
    sessionsTotal: 6,
    sessionsUsed: 1,
    sessionsReserved: 1,
    sessionsRemaining: 4,
    validUntil: new Date("2027-03-20T09:00:00Z"),
    paidUntil: new Date("2027-03-20T09:00:00Z"),
    upcoming: [],
    past: [],
    ...over,
  };
}

function slot(id: string, startsAt: string, over: Partial<EntitlementSlot> = {}): EntitlementSlot {
  const start = new Date(startsAt);
  return {
    id,
    startsAt: start,
    endsAt: new Date(start.getTime() + 45 * 60_000),
    seatsLeft: 2,
    coachId: "c1",
    coach: COACH,
    refusal: null,
    ...over,
  };
}

// 21:30 بالتوقيت العالمي = 00:30 من اليوم التالي في الرياض
const SLOTS = [
  slot("s1", "2027-03-08T14:00:00Z", { refusal: "booking.slot_full", seatsLeft: 0 }),
  slot("s2", "2027-03-08T15:00:00Z"),
  slot("s3", "2027-03-08T21:30:00Z", { seatsLeft: 1 }),
];

function view(query: Record<string, string>, over?: Partial<CustomerService>, slots = SLOTS) {
  return toServicesView(
    { services: [service(over)], open: { id: "e1", slots } },
    { locale: "ar", path: "/account", query: parseBookingQuery(query), now: NOW },
  );
}

describe("عرض الحجز", () => {
  it("الأيام والأوقات بتوقيت الرياض، والمكتمل بلا رابط، والرصيد من الحق", () => {
    const [shown] = view({}).services;
    expect(shown?.picker?.days.map((day) => day.key)).toEqual(["2027-03-08", "2027-03-09"]);
    expect(shown?.picker?.slots).toMatchObject([
      { id: "s1", note: text.full, href: null },
      { id: "s2", time: "6:00 م", note: "بقي مقعدان" },
    ]);
    expect(shown?.allowance.value).toBe("4 من 6");
    expect(shown?.until).toContain("بتوقيت الرياض");
  });

  it("عدة مدربين: «كل المدربين» ثم أسماؤهم، والاختيار يصفّي ويبقى في الروابط", () => {
    const other = { coachId: "c2", coach: { ar: "مدرب ثانٍ", en: "Second coach" } };
    const slots = [...SLOTS, slot("s4", "2027-03-09T15:00:00Z", other)];
    const shown = view({ coach: "c2", slot: "s4" }, {}, slots).services[0];
    const picker = shown?.picker;
    expect(picker?.coaches.map((coach) => [coach.label, coach.current])).toEqual([
      [text.allCoaches, false],
      [COACH.ar, false],
      [other.coach.ar, true],
    ]);
    expect(picker?.days.map((day) => day.key)).toEqual(["2027-03-09"]);
    expect(picker?.slots.map((item) => item.id)).toEqual(["s4"]);
    expect(picker?.slots[0]?.href).toContain("coach=c2");
    expect(shown?.confirm?.backHref).toContain("coach=c2");
  });

  it("مدرب واحد: لا اختيار، ومعرّف غريب لا يخفي المواعيد", () => {
    expect(view({}).services[0]?.picker?.coaches).toEqual([]);
    expect(view({ coach: "x" }).services[0]?.picker?.days).toHaveLength(2);
  });

  it("الموعد المختار يفتح التأكيد، والمكتمل أو المختفي يقول السبب بلا تأكيد", () => {
    expect(view({ slot: "s2" }).services[0]?.confirm).toMatchObject({
      slotId: "s2",
      day: "2027-03-08",
    });
    for (const [id, problem] of [
      ["s1", text.problems.slot_full],
      ["gone", text.problems.stale],
    ] as const) {
      const shown = view({ slot: id });
      expect(shown.services[0]?.confirm).toBeNull();
      expect(shown.result).toEqual({ kind: "problem", text: problem });
    }
  });

  it("المنتهية والمغلقة والمستنفدة وبلا مواعيد وقيد المراجعة: سبب واضح بلا اختيار موعد", () => {
    const review = SLOTS.map((item) => ({ ...item, refusal: "booking.payment_under_review" }));
    const cases = [
      [view({}, { state: "expired" }), text.state.expired],
      [view({}, { state: "closed" }), text.state.closed],
      [view({}, { sessionsRemaining: 0 }), servicesAr.units.session.allBooked],
      [view({}, {}, []), text.state.noSlots],
      [view({}, {}, review), text.problems.payment_under_review],
    ] as const;
    for (const [shown, state] of cases) {
      expect(shown.services[0]).toMatchObject({ state, picker: null, confirm: null });
    }
  });

  it("باقة تدريب شخصي فيها مجاني: ما اشتُري مفصّلًا، والرصيد من الإجمالي بكلمة «حصة»", () => {
    const pkg = { kind: "sessions", sessions: 8, freeSessions: 2 } as const;
    const shown = view(
      {},
      { category: "personal_training", package: pkg, sessionsTotal: 8, sessionsRemaining: 7 },
    );
    expect(shown.title).toBe("حصصك ومواعيدك");
    expect(shown.services[0]).toMatchObject({
      bought: "6 حصص + حصتان مجانًا، الإجمالي 8",
      allowance: { label: "الحصص المتبقية", value: "7 من 8" },
    });
    expect(view({}).services[0]?.bought).toBeNull();
  });

  it("بعد نهاية المدة المشتراة: التعويض وحده", () => {
    const shown = view({}, { paidUntil: new Date("2027-03-06T09:00:00Z") });
    expect(shown.services[0]?.state).toBe(text.state.makeup);
    expect(shown.services[0]?.picker).not.toBeNull();
  });

  it("نتيجة الرابط: حجز موجود فعلًا أو سبب من القائمة، ولا نص من الرابط", () => {
    const booking = {
      id: "b1",
      startsAt: new Date("2027-03-08T15:00:00Z"),
      endsAt: new Date("2027-03-08T15:45:00Z"),
      coach: COACH,
      status: "booked" as const,
    };
    expect(view({ booked: "b1" }, { upcoming: [booking] }).result?.kind).toBe("done");
    expect(view({ booked: "forged" }).result).toBeNull();
    expect(view({ problem: "<b>" }).result).toBeNull();
    expect(view({ problem: "weekly_limit" }).result?.text).toBe(text.problems.weekly_limit);
  });

  it("موعد حجزه هو: «محجوز لك» لا «لك حجز آخر»", () => {
    const start = new Date("2027-03-08T15:00:00Z");
    const mine = {
      id: "b1",
      startsAt: start,
      endsAt: start,
      coach: COACH,
      status: "booked" as const,
    };
    const slots = [slot("s2", start.toISOString(), { refusal: "booking.customer_overlap" })];
    const shown = view({}, { upcoming: [mine] }, slots);
    expect(shown.services[0]?.picker?.slots[0]?.note).toBe(text.yours);
  });

  it("كل سبب مجال له رسالة، والمجهول عام", () => {
    expect(bookingProblem("booking.slot_not_open")).toBe("stale");
    expect(bookingProblem("booking.makeup_only")).toBe("makeup_only");
    expect(bookingProblem("booking.unheard_of")).toBe("generic");
    expect(bookingHref("/account", { service: "e1", day: "2027-03-08" })).toBe(
      "/account?service=e1&day=2027-03-08#services",
    );
  });
});
