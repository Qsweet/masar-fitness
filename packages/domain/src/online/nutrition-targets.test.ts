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

  it.each<[string, Partial<NutritionAnswers>, NutritionOverride, number, number]>([
    ["رجل 50 كجم", { weightKg: 50 }, { proteinGrams: 210, waterCups: 20 }, 95, 10],
    ["امرأة 42 كجم", { sex: "female", weightKg: 42 }, { proteinGrams: 140, waterCups: 16 }, 71, 8],
    ["رجل 130 كجم", { weightKg: 130 }, { proteinGrams: 80, waterCups: 10 }, 210, 18],
  ])(
    "%s: تجاوز لا تعطيه المعادلة لوزنه، فيبقى رقمها",
    (_name, changes, override, protein, cups) => {
      const applied = targets(changes, override);
      expect(applied).toMatchObject({ proteinGrams: protein, waterCups: cups });
      expect(applied).toEqual(targets(changes));
    },
  );

  // رجل 82 كجم: 82 × 1.6 = 131 إلى 82 × 2.05 = 168 جم، و11 كوبًا إلى 13 للنشط
  it.each<[Partial<NutritionAnswers>, NutritionOverride, "staff" | "formula"]>([
    [{}, { proteinGrams: 130 }, "formula"],
    [{}, { proteinGrams: 131 }, "staff"],
    [{}, { proteinGrams: 168 }, "staff"],
    [{}, { proteinGrams: 169 }, "formula"],
    [{}, { waterCups: 10 }, "formula"],
    [{}, { waterCups: 11 }, "staff"],
    [{}, { waterCups: 13 }, "staff"],
    [{}, { waterCups: 14 }, "formula"],
    [{ sex: "female", weightKg: 42 }, { proteinGrams: 76 }, "staff"],
    [{ sex: "female", weightKg: 42 }, { proteinGrams: 77 }, "formula"],
  ])("طرفا مدى المشترك %o مع %o: المصدر %s", (changes, override, source) => {
    const applied = targets(changes, override);
    const isProtein = override.proteinGrams !== undefined;
    expect(isProtein ? applied.proteinSource : applied.waterSource).toBe(source);
    if (source === "formula") expect(applied).toEqual(targets(changes));
    else expect(applied).toMatchObject(override);
  });

  it("رفض أحد الحقلين لا يُسقط الآخر", () => {
    expect(targets({}, { proteinGrams: 210, waterCups: 12 })).toMatchObject({
      proteinGrams: 156,
      proteinSource: "formula",
      waterCups: 12,
      waterSource: "staff",
    });
    expect(targets({}, { proteinGrams: 140, waterCups: 20 })).toMatchObject({
      proteinGrams: 140,
      proteinSource: "staff",
      waterCups: 11,
      waterSource: "formula",
    });
  });

  it("ناتج المعادلة نفسه داخل مدى صاحبه دائمًا، عند كل وزن", () => {
    for (const sex of ["male", "female"] as const) {
      const { min, max } = NUTRITION_WEIGHT_KG[sex];
      for (let weightKg = min; weightKg <= max; weightKg += 0.5) {
        const { proteinGrams, waterCups } = targets({ sex, weightKg });
        const same = targets({ sex, weightKg }, { proteinGrams, waterCups });
        expect([same.proteinSource, same.waterSource]).toEqual(["staff", "staff"]);
      }
    }
  });

  it.each<Partial<NutritionAnswers>>([
    ...(Object.keys(COMPLETE) as NutritionInput[]).map((key) => ({ [key]: undefined })),
    { weightKg: 250 },
    { weightKg: Number.NaN },
    { trainingDays: 8 },
    { goal: "unsupported" },
  ])("التجاوز لا يحوّل نتيجة بلا رقم إلى رقم: %o", (changes) => {
    const answers = { ...COMPLETE, ...changes };
    const result = resolveNutritionTargets(answers, { waterCups: 12, proteinGrams: 140 });
    expect(result.status).not.toBe("ready");
    expect(result).toEqual(resolveNutritionTargets(answers));
  });
});

it("مدى المعادلة المعروض للإدارة يحوي ناتج أي مشترك ضمن الحدود", () => {
  const span = nutritionTargetSpan();
  expect(span).toEqual({ proteinGrams: { min: 61, max: 210 }, waterCups: { min: 8, max: 20 } });
});
