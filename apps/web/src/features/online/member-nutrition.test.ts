import { describe, expect, it } from "vitest";
import { surveyText } from "@/i18n/dictionaries/online-ar";
import { confirmedActivity, confirmedAge, memberNutrition } from "./member-nutrition";
import type { Answers } from "./model";

const ANSWERS: Answers = { sex: "male", goal: "بناء العضل", days: ["أحد", "ثلاثاء", "خميس"] };
const WEIGHED = { day: "2026-10-05", kg: 90 };
const META = { ageBracket: "31_45", dailyActivity: "desk" } as const;
const FACTS = { answers: ANSWERS, meta: META, foodCleared: true, program: {} };

function proteinOf(result: ReturnType<typeof memberNutrition>) {
  return result.status === "ready" ? result.targets.proteinGrams : result.status;
}

describe("memberNutrition", () => {
  it("يحسب من آخر وزن وإجابات الاستبيان لا من بيانات الشراء", () => {
    const seeded = { ...META, gender: "female", goalId: "fat_loss", initialWeightKg: 64 } as const;
    expect(memberNutrition({ ...FACTS, meta: seeded }, WEIGHED)).toEqual(
      memberNutrition(FACTS, WEIGHED),
    );
    expect(proteinOf(memberNutrition(FACTS, WEIGHED))).toBe(184);
  });

  it("وزن صفحة الشراء لا يغني عن قياس", () => {
    const meta = { ...META, initialWeightKg: 82 };
    expect(memberNutrition({ ...FACTS, meta }, undefined)).toEqual({
      status: "incomplete",
      missing: ["weightKg"],
    });
  });

  it("ملف قديم بقيم افتراضية: يُسأل عن العمر والحركة", () => {
    const meta = { ageBracket: "18_30", dailyActivity: "moderate" } as const;
    expect(memberNutrition({ ...FACTS, meta }, WEIGHED)).toEqual({
      status: "incomplete",
      missing: ["ageBracket", "dailyActivity"],
    });
    const confirmed = { ...meta, confirmedInputs: ["ageBracket", "dailyActivity"] } as const;
    expect(memberNutrition({ ...FACTS, meta: confirmed }, WEIGHED).status).toBe("ready");
    expect([confirmedAge(meta), confirmedActivity(meta)]).toEqual([undefined, undefined]);
    expect([confirmedAge({}), confirmedActivity({})]).toEqual([undefined, undefined]);
  });

  it("كل خيار هدف في الاستبيان له نتيجة معروفة", () => {
    const results = surveyText.goal[1].map((goal) => [
      goal,
      proteinOf(memberNutrition({ ...FACTS, answers: { ...ANSWERS, goal } }, WEIGHED)),
    ]);
    expect(results).toEqual([
      ["حرق الدهون", 171],
      ["بناء العضل", 184],
      ["قوة", 162],
      ["لياقة", "unsupported_goal"],
      ["تنظيم يومي", "unsupported_goal"],
    ]);
  });

  it("أيام بلا اختيار ناقصة لا صفر", () => {
    const answers = { ...ANSWERS, days: [] };
    expect(memberNutrition({ ...FACTS, answers }, WEIGHED)).toMatchObject({
      missing: ["trainingDays"],
    });
  });

  it("من لم يجتز بوابة الطعام لا يصل إلى الحساب ولو ضبطت الإدارة تجاوزًا", () => {
    const program = { targetOverride: { waterCups: 8, proteinGrams: 140 } };
    expect(memberNutrition({ ...FACTS, foodCleared: false, program }, WEIGHED)).toEqual({
      status: "withheld",
    });
  });
});
