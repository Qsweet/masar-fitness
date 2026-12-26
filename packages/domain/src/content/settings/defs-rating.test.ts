import { describe, expect, it } from "vitest";
import type { SettingIssue } from "./check";
import { checkRating } from "./defs/club";
import { SETTINGS } from "./registry";

const reasons = (issues: readonly SettingIssue[]) =>
  issues.map((issue) => `${issue.field}:${issue.reason}`);

/** تقييم Google (القرار 165): سطر الثقة وشارة الرئيسية، لكلٍّ مفتاحه وما يلزمه. */
describe("تقييم Google", () => {
  it("التقييم لا يُعرض بلا قيمته وعدده وتاريخه", () => {
    const rating = { showLine: false, show: true, value: "4.5", count: "", asOf: "" };
    expect(reasons(checkRating(rating))).toEqual([
      "count:settings.required",
      "asOf:settings.required",
    ]);
    expect(checkRating({ ...rating, show: false })).toEqual([]);
  });

  it("سطر التقييم يلزمه القيمة والعدد دون التاريخ، والعدد واحد على الأقل", () => {
    const line = { showLine: true, show: false, value: "", count: "", asOf: "" };
    expect(reasons(checkRating(line))).toEqual([
      "value:settings.required",
      "count:settings.required",
    ]);
    expect(checkRating({ ...line, value: "4.5", count: "1903" })).toEqual([]);
    expect(reasons(checkRating({ ...line, value: "4.5", count: "0" }))).toEqual([
      "count:settings.count_min",
    ]);
    expect(reasons(checkRating({ ...line, showLine: false, count: "0" }))).toEqual([
      "count:settings.count_min",
    ]);
  });

  it("صيغة التقييم خانة عشرية واحدة من 1.0 إلى 5.0، والعدد صحيح", () => {
    const valid = { showLine: true, show: false, value: "4.5", count: "1903", asOf: "" };
    expect(SETTINGS["club.rating"].validate(valid, { knownPaths: new Set<string>() }).ok).toBe(
      true,
    );
    for (const value of ["0.9", "5.1", "4.55", "4", "4,5", "٤.٥x"]) {
      expect(
        SETTINGS["club.rating"].validate({ ...valid, value }, { knownPaths: new Set<string>() }).ok,
        value,
      ).toBe(false);
    }
    for (const count of ["1.5", "-3", "1,903", "abc"]) {
      expect(
        SETTINGS["club.rating"].validate({ ...valid, count }, { knownPaths: new Set<string>() }).ok,
        count,
      ).toBe(false);
    }
  });

  it("تقييم حُفظ قبل سطر الثقة يُقرأ بأرقامه والسطر مطفأ: نشر الكود لا يُظهر شيئًا بلا فعل المالك", () => {
    const stored = { show: false, value: "4.6", count: "1850", asOf: "2026-11-28" };
    expect(SETTINGS["club.rating"].read(stored)).toEqual({
      showLine: false,
      value: "4.6",
      count: "1850",
      show: false,
      asOf: "2026-11-28",
    });
    // الشارة القديمة مفعَّلة: تبقى كما كانت، والسطر الجديد لا يتبعها
    expect(SETTINGS["club.rating"].read({ ...stored, show: true })).toMatchObject({
      show: true,
      showLine: false,
    });
    expect(SETTINGS["club.rating"].read({ ...stored, showLine: true })?.showLine).toBe(true);
    expect(SETTINGS["club.rating"].read("4.5")).toBeNull();
    expect(SETTINGS["club.rating"].read(null)).toBeNull();
  });

  it("إعداد محفوظ غير صالح لا يُقرأ، فيعود الافتراضي لا قيمة منه", () => {
    const stored = { showLine: true, show: false, value: "4.5", count: "1903", asOf: "" };
    expect(SETTINGS["club.rating"].read(stored)).not.toBeNull();
    const invalid: readonly unknown[] = [
      { ...stored, value: "5.1" },
      { ...stored, value: "4" },
      { ...stored, count: "-5" },
      { ...stored, count: "12345678" },
      { ...stored, value: 4.5 },
      { ...stored, count: 1903 },
      { ...stored, showLine: "yes" },
    ];
    for (const raw of invalid) {
      expect(SETTINGS["club.rating"].read(raw), JSON.stringify(raw)).toBeNull();
    }
  });
});
