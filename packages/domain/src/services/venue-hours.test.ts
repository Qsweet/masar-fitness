import { describe, expect, it } from "vitest";
import type { ServiceCategory } from "./offer";
import { serviceSaleGaps, type ServiceSaleFacts } from "./sale-gate";
import { PUBLISHED_HOURS, VENUE } from "./venue-fixtures";
import { isWithinVenueHours } from "./venue-hours";

const MINUTE_MS = 60_000;

/** موعد بساعة الرياض (UTC+3) في يوم من يناير 2027: الأحد 10، الجمعة 15. */
function slot(category: ServiceCategory, day: number, time: string, minutes = 60) {
  const startsAt = new Date(`2027-01-${String(day).padStart(2, "0")}T${time}:00+03:00`);
  return { category, startsAt, endsAt: new Date(startsAt.getTime() + minutes * MINUTE_MS) };
}

describe("ساعات الحصص والمرفق (القرار 174)", () => {
  it("السباحة: داخل 13:00-22:00 وداخل ساعات المسبح معًا", () => {
    expect(isWithinVenueHours(slot("swimming", 10, "13:00"), VENUE)).toBe(true);
    expect(isWithinVenueHours(slot("swimming", 10, "21:00"), VENUE)).toBe(true);
    expect(isWithinVenueHours(slot("swimming", 10, "12:30"), VENUE)).toBe(false);
    expect(isWithinVenueHours(slot("swimming", 10, "21:30"), VENUE)).toBe(false);
  });

  it("السباحة يوم الجمعة: 15:00-21:00 فقط", () => {
    expect(isWithinVenueHours(slot("swimming", 15, "15:00"), VENUE)).toBe(true);
    expect(isWithinVenueHours(slot("swimming", 15, "20:00"), VENUE)).toBe(true);
    expect(isWithinVenueHours(slot("swimming", 15, "14:00"), VENUE)).toBe(false);
    expect(isWithinVenueHours(slot("swimming", 15, "20:30"), VENUE)).toBe(false);
  });

  it("بقية الفئات: 08:00-01:00 عابرةً منتصف الليل، وداخل ساعات النادي", () => {
    expect(isWithinVenueHours(slot("personal_training", 10, "08:00"), VENUE)).toBe(true);
    expect(isWithinVenueHours(slot("personal_training", 10, "07:30"), VENUE)).toBe(false);
    // الاثنين 00:00-01:00 ذيل الأحد؛ و00:30-01:30 يتجاوز نافذة الحصص
    expect(isWithinVenueHours(slot("rehab", 11, "00:00"), VENUE)).toBe(true);
    expect(isWithinVenueHours(slot("rehab", 11, "00:30"), VENUE)).toBe(false);
    // الجمعة: النادي يفتح 13:00 ويغلق منتصف الليل، فلا ذيل بعده
    expect(isWithinVenueHours(slot("personal_training", 15, "12:00"), VENUE)).toBe(false);
    expect(isWithinVenueHours(slot("personal_training", 15, "23:00"), VENUE)).toBe(true);
    expect(isWithinVenueHours(slot("personal_training", 16, "00:00"), VENUE)).toBe(false);
  });

  it("فترة خاصة تغلب المعتاد، وفترة «مغلق» لا موعد فيها، ونافذة النادي تغلب نافذة المالك", () => {
    const empty = { opens: "", closes: "" };
    const area = { satThu: { opens: "21:00", closes: "02:00" }, fri: empty };
    const special = { name: { ar: "رمضان", en: "Ramadan" }, from: "2027-01-10", to: "2027-01-10" };
    const ramadan = { ...special, closed: false, gym: area, pool: area };
    const hours = { ...PUBLISHED_HOURS, specials: [ramadan] };
    const rules = { ...VENUE, facilityHours: hours };
    expect(isWithinVenueHours(slot("personal_training", 10, "20:00"), rules)).toBe(false);
    expect(isWithinVenueHours(slot("personal_training", 10, "21:00"), rules)).toBe(true);
    const closed = { ...hours, specials: [{ ...ramadan, closed: true }] };
    expect(
      isWithinVenueHours(slot("personal_training", 10, "21:00"), {
        ...VENUE,
        facilityHours: closed,
      }),
    ).toBe(false);
    const narrow = {
      ...VENUE,
      lessonWindows: { ...VENUE.lessonWindows, swimming: { startMinute: 960, endMinute: 1080 } },
    };
    expect(isWithinVenueHours(slot("swimming", 10, "15:00"), narrow)).toBe(false);
    expect(isWithinVenueHours(slot("swimming", 10, "16:00"), narrow)).toBe(true);
  });
});

describe("بوابة بيع الخدمة", () => {
  const READY: ServiceSaleFacts = {
    priceMinor: 69_900,
    offer: {
      category: "rehab",
      package: { kind: "sessions", sessions: 8 },
      sessionMinutes: 45,
      validityDays: 45,
    },
    termsPublished: true,
    activeCoaches: 1,
    bookableSeats: 3,
    rehabLicenceConfirmed: true,
  };

  it("مكتملة: لا نقص", () => {
    expect(serviceSaleGaps(READY)).toEqual([]);
  });

  it("كل نقص باسمه، والقائمة كلها تُرجَع", () => {
    expect(serviceSaleGaps({ ...READY, priceMinor: null })).toEqual(["price"]);
    expect(serviceSaleGaps({ ...READY, priceMinor: 0 })).toEqual(["price"]);
    expect(serviceSaleGaps({ ...READY, termsPublished: false })).toEqual(["terms"]);
    expect(serviceSaleGaps({ ...READY, activeCoaches: 0 })).toEqual(["active_coach"]);
    expect(serviceSaleGaps({ ...READY, bookableSeats: 0 })).toEqual(["bookable_capacity"]);
    expect(serviceSaleGaps({ ...READY, rehabLicenceConfirmed: false })).toEqual(["rehab_licence"]);
    const nothing = { ...READY, priceMinor: null, offer: null, termsPublished: false };
    expect(serviceSaleGaps({ ...nothing, activeCoaches: 0, bookableSeats: 0 })).toEqual([
      "price",
      "package",
      "session_length",
      "validity",
      "terms",
      "active_coach",
      "bookable_capacity",
    ]);
  });

  it("تأكيد الترخيص للتأهيل وحده", () => {
    const swim = { ...READY.offer, category: "swimming" } as ServiceSaleFacts["offer"];
    expect(serviceSaleGaps({ ...READY, offer: swim, rehabLicenceConfirmed: false })).toEqual([]);
  });
});
