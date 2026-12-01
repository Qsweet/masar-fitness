import { describe, expect, it } from "vitest";
import { demoProgram } from "./demo-program";
import {
  buildFoodCatalog,
  foodIdentity,
  normalizeFoodSearch,
  OTHER_FOOD_OPTION,
} from "./food-catalog";
import { chooseMeals, parseAnswer, programSchema, type Answers } from "./model";

const readyProfile: Answers = {
  goal: "لياقة",
  routine: "عمل",
  wake: "07:00",
  sleep: "22:00",
  breakfast: "08:00",
  lunch: "13:00",
  dinner: "19:00",
  snacks: "لا",
  foods: ["بيض"],
  avoid: [],
  allergy: "لا",
  intolerance: "لا",
  cooking: "30",
  training: "17:00",
  days: ["أحد"],
  equipment: "بدون أدوات",
  experience: "مبتدئ",
  safety: "لا",
};

describe("تخصيص الجدول من مكتبة البرنامج", () => {
  it("يتحقق من شكل المكتبة والإجابات", () => {
    expect(programSchema.safeParse(demoProgram).success).toBe(true);
    expect(parseAnswer("breakfast", ["27:30"])).toBeUndefined();
    expect(parseAnswer("foods", ["بيض", "بيض"])).toEqual(["بيض"]);
    expect(parseAnswer("equipment", ["دراجة"])).toBeUndefined();
  });

  it("يفضّل الأطعمة المختارة ويستبعد ما تجنبه المشترك", () => {
    expect(chooseMeals(demoProgram.meals, readyProfile, false)[0]).toMatchObject({
      meal: { key: "egg" },
      matchedFavorites: ["بيض"],
    });
    expect(
      chooseMeals(demoProgram.meals, { ...readyProfile, avoid: ["بيض"] }, false)[0]?.meal?.key,
    ).toBe("oat");
  });

  it.each(["allergy", "intolerance"] as const)("يوقف الوجبات عند عدم وضوح %s", (key) => {
    expect(chooseMeals(demoProgram.meals, { ...readyProfile, [key]: "غير متأكد" }, false)).toEqual(
      [],
    );
  });

  it("يستبعد الأرز في كل البدائل إذا استبعده المشترك باسم رز أو بألف مختلفة", () => {
    const results = chooseMeals(demoProgram.meals, { ...readyProfile, avoid: ["الأَرُزّ"] }, true);
    const eligible = results.flatMap(({ meal, alternatives }) =>
      meal ? [meal, ...alternatives] : alternatives,
    );
    expect(eligible.length).toBeGreaterThan(3);
    expect(
      eligible.every(({ ingredients }) =>
        ingredients.every((ingredient) => foodIdentity(ingredient) !== "ارز"),
      ),
    ).toBe(true);
  });

  it("يعرض البدائل المطابقة فقط ولا يعرض اختيارات غير مناسبة للوقت", () => {
    const [breakfast] = chooseMeals(demoProgram.meals, { ...readyProfile, cooking: "15" }, true);
    expect(breakfast?.meal?.key).toBe("oat");
    expect(breakfast?.alternatives.every(({ minutes }) => minutes <= 15)).toBe(true);
    expect(breakfast?.alternatives.map(({ key }) => key)).not.toContain("oat");
  });

  it("يوقف الوجبات عند وجود مكوّن مستبعد لا يعرفه الكتالوج", () => {
    expect(chooseMeals(demoProgram.meals, { ...readyProfile, avoid: ["أُخْرى"] }, false)).toEqual(
      [],
    );
  });
});

describe("كتالوج الطعام المنشور", () => {
  it("يشتق الاختيارات من الوصفات ويبقي التسميات المحفوظة", () => {
    const published = [{ ingredients: ["أرز", "دجاج", "زبادي"] }];
    const options = buildFoodCatalog(published, ["رز", "لبن", OTHER_FOOD_OPTION.value]);
    expect(options.map(({ value }) => value)).toEqual(
      expect.arrayContaining(["رز", "دجاج", "لبن", "زبادي"]),
    );
    expect(options.filter(({ value }) => foodIdentity(value) === "ارز")).toHaveLength(1);
    expect(options.find(({ value }) => value === "رز")?.searchText).toContain(
      normalizeFoodSearch("أَرُزّ"),
    );
    expect(options.map(({ value }) => value)).not.toContain(OTHER_FOOD_OPTION.value);
  });

  it("يقبل الطعام المنشور فقط ويحصر (أخرى) في الاستبعاد", () => {
    const options = buildFoodCatalog([{ ingredients: ["رز", "سلمون"] }]);
    expect(parseAnswer("foods", ["أرز", "سلمون", "رز"], options)).toEqual(["رز", "سلمون"]);
    expect(parseAnswer("foods", ["جبن"], options)).toBeUndefined();
    expect(parseAnswer("foods", [OTHER_FOOD_OPTION.value], options)).toBeUndefined();
    expect(parseAnswer("avoid", [OTHER_FOOD_OPTION.value], options)).toEqual([
      OTHER_FOOD_OPTION.value,
    ]);
  });

  it("تغطي بيانات المعاينة كل وجبة بعدة خيارات ومجموعات مكونات", () => {
    for (const slot of ["breakfast", "lunch", "dinner"] as const) {
      expect(demoProgram.meals.filter((meal) => meal.slot === slot)).toHaveLength(6);
    }
    const options = buildFoodCatalog(demoProgram.meals);
    expect(new Set(options.map(({ category }) => category)).size).toBeGreaterThanOrEqual(6);
  });
});
