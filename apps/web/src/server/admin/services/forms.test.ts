import type { ServicePackageRow } from "@masar/db";
import { money } from "@masar/domain";
import { describe, expect, it } from "vitest";
import { getAdminDictionary } from "@/i18n/admin";
import { NEW_SLOT_VALUES, readReport, readSlotRequest, reportQuery } from "./slot-form";
import { PACKAGE_LIMITS, packageInput, packageValues } from "./package-form";
import { offerLine, termsLine } from "./package-view";

const SLOT = {
  coachId: "0190a0d0-0000-7000-8000-000000000001",
  startsAt: "2027-02-01T16:00",
  minutes: "60",
  capacity: "20",
  weeks: "4",
};

const reasons = (values: Record<string, string>) => {
  const result = readSlotRequest(values);
  return result.ok ? {} : Object.fromEntries(result.error.map((item) => [item.field, item.reason]));
};

describe("نموذج الموعد", () => {
  it("يُقرأ بساعة الرياض", () => {
    const result = readSlotRequest(SLOT);
    expect(result.ok && result.value).toEqual({
      coachId: SLOT.coachId,
      startsAt: new Date("2027-02-01T13:00:00Z"),
      endsAt: new Date("2027-02-01T14:00:00Z"),
      capacity: 20,
      weeks: 4,
    });
  });

  it("لا قيمة افتراضية لعدد الأماكن ولا للمدة: النموذج الجديد يُرفض بحقوله", () => {
    expect(reasons({ ...NEW_SLOT_VALUES })).toEqual({
      coachId: "slot.coach_required",
      startsAt: "slot.start_invalid",
      minutes: "slot.minutes_invalid",
      capacity: "slot.capacity_invalid",
    });
  });

  it("الأماكن من 1 إلى 35، والأسابيع من 1 إلى 26", () => {
    for (const capacity of ["0", "36", "", "2.5", "-1"]) {
      expect(reasons({ ...SLOT, capacity })).toEqual({ capacity: "slot.capacity_invalid" });
    }
    expect(readSlotRequest({ ...SLOT, capacity: "35" }).ok).toBe(true);
    expect(reasons({ ...SLOT, weeks: "27" })).toEqual({ weeks: "slot.weeks_invalid" });
  });

  it("نتيجة التكرار تُقرأ من الرابط بحدودها", () => {
    const report = { created: 3, skipped: ["2027-02-08"] };
    const query = new URLSearchParams(reportQuery(report));
    expect(readReport(query.get("created"), query.get("skipped"))).toEqual(report);
    expect(readReport("999", undefined)).toBeNull();
    expect(readReport("2", "<b>.2027-02-08")).toEqual({ created: 2, skipped: ["2027-02-08"] });
  });
});

describe("نموذج الباقة", () => {
  it("النموذج الفارغ يبقى فارغًا: لا سعر ولا مدة ولا جلسات من عندنا", () => {
    const { sortOrder, ...rest } = packageInput({});
    expect(sortOrder).toBe("0");
    expect(Object.keys(rest)).toHaveLength(Object.keys(PACKAGE_LIMITS).length - 1);
    expect(new Set(Object.values(rest))).toEqual(new Set([""]));
  });

  it("صفحة تأكيد العرض للبيع تكتب السعر والشروط المحفوظة", () => {
    const text = getAdminDictionary().services.packages;
    const row = {
      current: {
        price: money(60_000),
        terms: {
          category: "swimming",
          package: { kind: "sessions", sessions: 8 },
          validityDays: 45,
          sessionMinutes: 60,
          private: false,
        },
      },
    } as unknown as ServicePackageRow;
    const line = offerLine(row, text);
    expect(line).toContain("600");
    expect(line).toContain(termsLine(row, text));
    expect(offerLine({ ...row, current: null }, text)).toBe(text.noTerms);
  });

  it("باقة قائمة فيها مجاني تملأ الخانتين، وسطرها في القائمة بكلمة الخدمة", () => {
    const text = getAdminDictionary().services.packages;
    const row = (category: string, freeSessions?: number) =>
      ({
        name: { ar: "", en: "" },
        summary: { ar: "", en: "" },
        current: {
          price: money(67_500),
          terms: {
            category,
            package: { kind: "sessions", sessions: 8, ...(freeSessions ? { freeSessions } : {}) },
            validityDays: 45,
            sessionMinutes: 60,
          },
        },
      }) as unknown as ServicePackageRow;
    expect(packageValues(row("personal_training", 2))).toMatchObject({
      sessions: "6",
      freeSessions: "2",
    });
    expect(packageValues(row("swimming"))).toMatchObject({ sessions: "8", freeSessions: "0" });
    expect(termsLine(row("personal_training", 2), text)).toBe(
      "6 حصص + حصتان مجانًا، الإجمالي 8، صالحة 45 يومًا، مدة الحصة 60 دقيقة",
    );
    expect(termsLine(row("swimming"), text)).toBe(
      "عدد الجلسات: 8، صالحة 45 يومًا، مدة الجلسة 60 دقيقة",
    );
  });
});
