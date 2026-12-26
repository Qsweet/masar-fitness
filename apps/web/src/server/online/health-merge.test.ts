import { describe, expect, it } from "vitest";
import { isStricterStage, stricterHealth } from "./health-merge";

const CLEAR = {
  answers: { safety: "لا", pregnancy: "none", sex: "female" },
  femaleStage: "standard",
} as const;

describe("الحالة الأشد عند ضم اشتراكين", () => {
  it.each([
    ["نعم", "لا"],
    ["لا", "نعم"],
  ])("إصابة في أحد الملفين تبقى: %s مع %s", (own, other) => {
    const merged = stricterHealth(
      { answers: { safety: own }, femaleStage: undefined },
      { answers: { safety: other }, femaleStage: undefined },
    );
    expect(merged.safety).toBe("نعم");
  });

  it("السليم في الملفين يُسأل عنه من جديد", () => {
    expect(stricterHealth(CLEAR, CLEAR)).toMatchObject({
      safety: undefined,
      pregnancy: undefined,
      sex: "female",
      femaleStage: "standard",
    });
  });

  it("الحمل والحساسية وعدم التحمل والممنوعات من أي ملف تبقى", () => {
    const other = {
      answers: { pregnancy: "pregnant", allergy: "نعم", intolerance: "غير متأكد", avoid: ["سمك"] },
      femaleStage: "pregnant",
    } as const;
    const own = {
      answers: { ...CLEAR.answers, allergy: "لا", intolerance: "لا", avoid: ["بيض"] },
      femaleStage: "standard",
    } as const;
    const expected = {
      pregnancy: "pregnant",
      allergy: "نعم",
      intolerance: "غير متأكد",
      femaleStage: "pregnant",
    };
    const list = (value: { avoid: readonly string[] }) => ({ ...value, avoid: [...value.avoid] });
    const [first, second] = [
      { ...own, answers: list(own.answers) },
      { ...other, answers: list(other.answers) },
    ];
    expect(stricterHealth(first, second)).toMatchObject({ ...expected, avoid: ["بيض", "سمك"] });
    expect(stricterHealth(second, first)).toMatchObject({ ...expected, avoid: ["سمك", "بيض"] });
  });

  it("جنس مختلف يُسأل عنه، والمرحلة الأشد وحدها تغيّر المحفوظ", () => {
    const man = { answers: { sex: "male" }, femaleStage: undefined };
    expect(stricterHealth(man, CLEAR).sex).toBeUndefined();
    expect(isStricterStage("pregnant", "postpartum_nursing")).toBe(true);
    expect(isStricterStage("standard", undefined)).toBe(false);
    expect(isStricterStage("pregnant", "pregnant")).toBe(false);
  });
});
