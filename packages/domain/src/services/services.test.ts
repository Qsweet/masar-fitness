import { describe, expect, it } from "vitest";
import { clubMoment, clubWeekStart } from "./club-time";
import {
  entitlementStanding,
  entitlementState,
  isEntitlementOpen,
  serviceValidUntil,
} from "./entitlement";
import { checkServiceOffer, type ServiceOfferTerms } from "./offer";

const PAID_AT = new Date("2027-01-10T09:00:00Z");
const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

function reason(result: { ok: true } | { ok: false; error: { reason: string } }): string | null {
  return result.ok ? null : result.error.reason;
}

describe("checkServiceOffer", () => {
  const OFFER: ServiceOfferTerms = {
    category: "personal_training",
    package: { kind: "sessions", sessions: 8 },
    validityDays: 45,
    sessionMinutes: 60,
    private: false,
  };

  it("يقبل باقة جلسات وباقة مدة", () => {
    expect(checkServiceOffer(OFFER).ok).toBe(true);
    expect(checkServiceOffer({ ...OFFER, package: { kind: "period", daysPerWeek: 5 } }).ok).toBe(
      true,
    );
  });

  it.each([
    [{ package: { kind: "sessions", sessions: 0 } }, "service_offer.sessions_invalid"],
    [{ package: { kind: "sessions", sessions: 1.5 } }, "service_offer.sessions_invalid"],
    [
      { package: { kind: "sessions", sessions: 4, freeSessions: 4 } },
      "service_offer.free_sessions_invalid",
    ],
    [
      { package: { kind: "sessions", sessions: 4, freeSessions: -1 } },
      "service_offer.free_sessions_invalid",
    ],
    [{ package: { kind: "period", daysPerWeek: 8 } }, "service_offer.days_per_week_invalid"],
    [{ validityDays: 0 }, "service_offer.validity_invalid"],
    [{ sessionMinutes: 4 }, "service_offer.session_minutes_invalid"],
  ] as const)("يرفض %j", (override, expected) => {
    expect(reason(checkServiceOffer({ ...OFFER, ...override }))).toBe(expected);
  });

  it("التأهيل خاص دائمًا", () => {
    const rehab = { ...OFFER, category: "rehab" } as const;
    expect(reason(checkServiceOffer(rehab))).toBe("service_offer.rehab_must_be_private");
    expect(checkServiceOffer({ ...rehab, private: true }).ok).toBe(true);
  });
});

describe("الحق: الصلاحية والرصيد", () => {
  it("الصلاحية من وقت الدفع بأيام كاملة، والنهاية حدّ غير مشمول", () => {
    const until = serviceValidUntil(PAID_AT, 14);
    expect(until.toISOString()).toBe("2027-01-24T09:00:00.000Z");
    const record = { status: "active", validUntil: until } as const;
    expect(entitlementState(record, new Date(until.getTime() - 1))).toBe("active");
    expect(entitlementState(record, until)).toBe("expired");
    expect(isEntitlementOpen(record, until)).toBe(false);
  });

  it("المعلّق والمغلق لا يصيران منتهيين ولا مفتوحين", () => {
    const later = new Date(PAID_AT.getTime() + 400 * DAY_MS);
    expect(entitlementState({ status: "pending", validUntil: null }, later)).toBe("pending");
    const closed = { status: "closed", validUntil: serviceValidUntil(PAID_AT, 14) } as const;
    expect(entitlementState(closed, PAID_AT)).toBe("closed");
    expect(isEntitlementOpen(closed, PAID_AT)).toBe(false);
  });

  it("المستهلك والمحجوز والمتبقي لباقة جلسات، وبلا عدد لباقة مدة", () => {
    const base = {
      status: "active",
      category: "rehab",
      validUntil: serviceValidUntil(PAID_AT, 30),
      sessionsBooked: 4,
      sessionsUsed: 3,
    } as const;
    const sessions = entitlementStanding(
      { ...base, package: { kind: "sessions", sessions: 6 } },
      PAID_AT,
    );
    expect(sessions).toMatchObject({
      state: "active",
      sessionsTotal: 6,
      sessionsUsed: 3,
      sessionsReserved: 1,
      sessionsRemaining: 2,
    });
    const period = entitlementStanding(
      { ...base, package: { kind: "period", daysPerWeek: 5 } },
      PAID_AT,
    );
    expect(period.sessionsTotal).toBeNull();
    expect(period.sessionsRemaining).toBeNull();
  });
});

describe("ساعة النادي (الرياض)", () => {
  it("21:30Z السبت = 00:30 الأحد بتوقيت الرياض", () => {
    const instant = new Date("2027-01-09T21:30:00Z");
    expect(clubMoment(instant)).toEqual({ date: "2027-01-10", weekday: 0, minuteOfDay: 30 });
    expect(clubWeekStart(instant)).toBe("2027-01-10");
  });

  it("السبت آخر الأسبوع الذي بدأ الأحد", () => {
    expect(clubWeekStart(new Date("2027-01-16T20:59:00Z"))).toBe("2027-01-10");
    expect(clubWeekStart(new Date("2027-01-16T21:00:00Z"))).toBe("2027-01-17");
  });
});
