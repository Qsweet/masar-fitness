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

  it("تقييم حُفظ قبل سطر الثقة يُقرأ بما أدخله المالك والسطر مفعَّل، لا يُسقط", () => {
    const stored = { show: true, value: "4.6", count: "1900", asOf: "2026-11-28" };
    expect(SETTINGS["club.rating"].read(stored)).toEqual({
      showLine: true,
      value: "4.6",
      count: "1900",
      show: true,
      asOf: "2026-11-28",
    });
    expect(SETTINGS["club.rating"].read({ ...stored, showLine: false })?.showLine).toBe(false);
    expect(SETTINGS["club.rating"].read("4.5")).toBeNull();
    expect(SETTINGS["club.rating"].read(null)).toBeNull();
  });
});
