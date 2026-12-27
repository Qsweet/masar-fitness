import { describe, expect, it } from "vitest";
import {
  isSkippableRepeat,
  isSlotCancelReason,
  validateCoachProfile,
  validateServicePackage,
  weeklySlots,
  type ServicePackageInput,
} from "./index";

/** القرار 179: مدخلات شاشات الخدمات. الأرقام قيم اختبار. */
const PACKAGE: ServicePackageInput = {
  category: "swimming",
  nameAr: "باقة اختبار",
  nameEn: "Test package",
  summaryAr: "",
  summaryEn: "",
  sortOrder: "",
  packageKind: "sessions",
  sessions: "٦",
  freeSessions: "",
  daysPerWeek: "",
  validityDays: "14",
  sessionMinutes: "45",
  price: "399",
};

function issues(input: Partial<ServicePackageInput>) {
  const checked = validateServicePackage({ ...PACKAGE, ...input });
  return checked.ok ? [] : checked.error.map((issue) => `${issue.field}:${issue.reason}`);
}

describe("باقة الخدمة", () => {
  it("جلسات بسعرها بالهللة", () => {
    const checked = validateServicePackage(PACKAGE);
    expect(checked).toMatchObject({
      ok: true,
      value: {
        priceMinor: 39_900,
        terms: { package: { kind: "sessions", sessions: 6 }, validityDays: 14, private: false },
      },
    });
  });

  it("مدة بأيام في الأسبوع، والتأهيل خاص دائمًا", () => {
    const checked = validateServicePackage({
      ...PACKAGE,
      category: "rehab",
      packageKind: "period",
      daysPerWeek: "5",
    });
    expect(checked).toMatchObject({
      ok: true,
      value: { terms: { package: { kind: "period", daysPerWeek: 5 }, private: true } },
    });
  });

  it("المجانية تُضاف فوق المدفوعة، وفراغها أو صفرها كباقة بلا مجاني", () => {
    const packageOf = (freeSessions: string) => {
      const checked = validateServicePackage({ ...PACKAGE, freeSessions });
      return checked.ok ? checked.value.terms.package : checked.error;
    };
    expect(packageOf("٢")).toEqual({ kind: "sessions", sessions: 8, freeSessions: 2 });
    expect(packageOf("0")).toEqual({ kind: "sessions", sessions: 6 });
    expect(packageOf(" ")).toEqual({ kind: "sessions", sessions: 6 });
    const invalid = ["freeSessions:service_offer.free_sessions_invalid"];
    expect(issues({ freeSessions: "-1" })).toEqual(invalid);
    expect(issues({ freeSessions: "1.5" })).toEqual(invalid);
    expect(issues({ freeSessions: "360" })).toEqual([]);
    expect(issues({ freeSessions: "361" })).toEqual(invalid);
  });

  it("باقة الأيام لا تقبل مجانيًا", () => {
    const period = { packageKind: "period", daysPerWeek: "5" };
    expect(issues({ ...period, freeSessions: "1" })).toEqual([
      "freeSessions:service_offer.free_sessions_period",
    ]);
    expect(issues({ ...period, freeSessions: "0" })).toEqual([]);
  });

  it("لا افتراض لما لم يُكتب: كل حقل ناقص خطأ عنده", () => {
    expect(
      issues({ packageKind: "", validityDays: "", sessionMinutes: "", price: "", nameAr: "" }),
    ).toEqual([
      "nameAr:catalog.name_length",
      "price:amount.invalid_format",
      "packageKind:service_offer.kind_required",
      "validityDays:service_offer.validity_invalid",
      "sessionMinutes:service_offer.session_minutes_invalid",
    ]);
    expect(issues({ price: "0" })).toEqual(["price:catalog.price_not_positive"]);
    expect(issues({ category: "yoga" })).toEqual(["category:service_offer.category_invalid"]);
  });
});

describe("ملف المدرب", () => {
  it("شهادة في كل سطر، والسطور الفارغة تُهمل", () => {
    const checked = validateCoachProfile({
      photoAssetId: null,
      bioAr: " نبذة  قصيرة ",
      bioEn: "",
      certificates: "شهادة أ\r\n\n شهادة ب ",
    });
    expect(checked).toEqual({
      ok: true,
      value: {
        photoAssetId: null,
        bio: { ar: "نبذة قصيرة", en: "" },
        certificates: ["شهادة أ", "شهادة ب"],
      },
    });
  });

  it("الطويل والكثير مرفوضان", () => {
    const checked = validateCoachProfile({
      photoAssetId: null,
      bioAr: "ن".repeat(401),
      bioEn: "",
      certificates: Array.from({ length: 13 }, () => "شهادة").join("\n"),
    });
    expect(checked).toMatchObject({
      ok: false,
      error: [{ reason: "coach.bio_too_long" }, { reason: "coach.too_many_certificates" }],
    });
  });
});

describe("تكرار الموعد", () => {
  it("الساعة نفسها كل أسبوع", () => {
    const slots = weeklySlots(
      { startsAt: new Date("2027-01-10T14:00:00Z"), endsAt: new Date("2027-01-10T15:00:00Z") },
      3,
    );
    expect(slots.map((slot) => slot.startsAt.toISOString())).toEqual([
      "2027-01-10T14:00:00.000Z",
      "2027-01-17T14:00:00.000Z",
      "2027-01-24T14:00:00.000Z",
    ]);
  });

  it("يُتخطى التعارض والإغلاق وحدهما", () => {
    expect(isSkippableRepeat("slot.coach_overlap")).toBe(true);
    expect(isSkippableRepeat("slot.capacity_invalid")).toBe(false);
    expect(isSlotCancelReason("coach_unavailable")).toBe(true);
    expect(isSlotCancelReason("نص حر")).toBe(false);
  });
});
