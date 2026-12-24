import { describe, expect, it } from "vitest";
import { NUTRITION_WEIGHT_KG } from "./nutrition-bounds";
import {
  nutritionTargetSpan,
  resolveNutritionTargets,
  type NutritionAnswers,
  type NutritionInput,
  type NutritionOverride,
} from "./nutrition-targets";

const COMPLETE: NutritionAnswers = {
  sex: "male",
  goal: "fat_loss",
  ageBracket: "18_30",
  dailyActivity: "moderate",
  weightKg: 82,
  trainingDays: 4,
};

function targets(changes: Partial<NutritionAnswers>, override?: NutritionOverride) {
  const result = resolveNutritionTargets({ ...COMPLETE, ...changes }, override);
  if (result.status !== "ready") throw new Error(result.status);
  return result.targets;
}

describe("resolveNutritionTargets", () => {
  it("يعطي نتيجة المعادلة نفسها بمعاملاتها الحالية", () => {
    expect(targets({})).toEqual({
      calories: 1890,
      proteinGrams: 156,
      proteinSource: "formula",
      waterCups: 11,
      waterLiters: "2.8",
      waterSource: "formula",
    });
  });

  it.each<[string, Partial<NutritionAnswers>, number, number, number]>([
    ["الوزن", { weightKg: 100 }, 2300, 190, 14],
    ["الجنس", { sex: "female" }, 1720, 139, 10],
    ["الهدف", { goal: "muscle" }, 2540, 168, 11],
    ["العمر", { ageBracket: "46_plus" }, 1720, 156, 11],
    ["الحركة", { dailyActivity: "active" }, 2110, 156, 13],
    ["الأيام", { trainingDays: 6 }, 2010, 156, 11],
  ])("%s يغيّر الناتج", (_name, changes, calories, proteinGrams, waterCups) => {
    expect(targets(changes)).toMatchObject({ calories, proteinGrams, waterCups });
  });

  it.each(Object.keys(COMPLETE) as NutritionInput[])("%s ناقص: لا رقم ويُسمّى الناقص", (key) => {
    expect(resolveNutritionTargets({ ...COMPLETE, [key]: undefined })).toEqual({
      status: "incomplete",
      missing: [key],
    });
  });

  it.each<["male" | "female", number, boolean]>([
    ["male", NUTRITION_WEIGHT_KG.male.min, true],
    ["male", NUTRITION_WEIGHT_KG.male.min - 0.1, false],
    ["male", NUTRITION_WEIGHT_KG.male.max, true],
    ["male", NUTRITION_WEIGHT_KG.male.max + 0.1, false],
    ["female", NUTRITION_WEIGHT_KG.female.min, true],
    ["female", NUTRITION_WEIGHT_KG.female.max + 0.1, false],
    ["male", 250, false],
    ["male", 0, false],
    ["male", Number.NaN, false],
    ["male", Number.POSITIVE_INFINITY, false],
  ])("%s بوزن %s: مقبول؟ %s", (sex, weightKg, accepted) => {
    const result = resolveNutritionTargets({ ...COMPLETE, sex, weightKg });
    expect(result.status).toBe(accepted ? "ready" : "out_of_range");
    if (!accepted) expect(result).toEqual({ status: "out_of_range", input: "weightKg" });
  });

  it.each([0, 8, -1])("أيام غير معقولة (%s) لا تعطي رقمًا", (trainingDays) => {
    expect(resolveNutritionTargets({ ...COMPLETE, trainingDays })).toEqual({
      status: "out_of_range",
      input: "trainingDays",
    });
  });

  it("هدف بلا معاملات لا يُستبدل بهدف آخر، ولا نطلب معه بقية البيانات", () => {
    const answers = { ...COMPLETE, goal: "unsupported", weightKg: undefined } as const;
    expect(resolveNutritionTargets(answers)).toEqual({ status: "unsupported_goal" });
  });

  it("التجاوز يخص حقله ويُعلن مصدره، واللترات من الأكواب المعروضة", () => {
    expect(targets({}, { waterCups: 12 })).toMatchObject({
      waterCups: 12,
      waterLiters: "3.0",
      waterSource: "staff",
      proteinGrams: 156,
      proteinSource: "formula",
    });
    expect(targets({}, { proteinGrams: 140 })).toMatchObject({
      proteinGrams: 140,
      proteinSource: "staff",
      waterSource: "formula",
    });
  });

  it("امرأة 42 كجم: تجاوز 210 جم و20 كوبًا فوق حدود جنسها، فيبقى رقم المعادلة", () => {
    const woman = { sex: "female", weightKg: 42 } as const;
    const formula = targets(woman);
    expect(formula).toMatchObject({ proteinGrams: 71, waterCups: 8 });
    expect(targets(woman, { proteinGrams: 210, waterCups: 20 })).toEqual(formula);
  });

  it("التجاوز نفسه ضمن حدود الرجل يُطبَّق عليه", () => {
    expect(targets({}, { proteinGrams: 210, waterCups: 20 })).toMatchObject({
      proteinGrams: 210,
      proteinSource: "staff",
      waterCups: 20,
      waterSource: "staff",
    });
  });

  it.each<["male" | "female", NutritionOverride, "staff" | "formula"]>([
    ["female", { proteinGrams: 140 }, "staff"],
    ["female", { proteinGrams: 141 }, "formula"],
    ["female", { waterCups: 16 }, "staff"],
    ["female", { waterCups: 17 }, "formula"],
    ["male", { waterCups: 10 }, "staff"],
    ["male", { waterCups: 9 }, "formula"],
  ])("حد الجنس %s مع %o: المصدر %s", (sex, override, source) => {
    const applied = targets({ sex }, override);
    const isProtein = override.proteinGrams !== undefined;
    expect(isProtein ? applied.proteinSource : applied.waterSource).toBe(source);
    if (source === "formula") expect(applied).toEqual(targets({ sex }));
  });

  it("رفض أحد الحقلين لا يُسقط الآخر", () => {
    expect(targets({ sex: "female" }, { proteinGrams: 210, waterCups: 12 })).toMatchObject({
      proteinGrams: 139,
      proteinSource: "formula",
      waterCups: 12,
      waterSource: "staff",
    });
  });

  it("التجاوز لا يعطي رقمًا لمن بياناته ناقصة أو خارج المدى", () => {
    const override = { waterCups: 8, proteinGrams: 140 };
    for (const weightKg of [undefined, 250])
      expect(resolveNutritionTargets({ ...COMPLETE, weightKg }, override).status).not.toBe("ready");
  });
});

it("مدى المعادلة المعروض للإدارة يحوي ناتج أي مشترك ضمن الحدود", () => {
  const span = nutritionTargetSpan();
  expect(span).toEqual({ proteinGrams: { min: 61, max: 210 }, waterCups: { min: 8, max: 20 } });
});
