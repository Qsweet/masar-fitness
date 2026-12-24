import { describe, expect, it } from "vitest";
import {
  buildPersonalizationEcho,
  computeAdaptiveNutrition,
  parseAgeBracket,
  parseDailyActivity,
  parseFemaleStage,
  parseOnlineGender,
  parseOnlineGoalId,
} from "./profile";

describe("online/profile (المعادلة الفسيولوجية الموحّدة للجنسين)", () => {
  it("يحسب سعرات وبروتين مختلفة بدقة بين الذكر والأنثى مع احترام الحد الأدنى الآمن", () => {
    const male = computeAdaptiveNutrition({
      gender: "male",
      femaleStage: "standard",
      ageBracket: "18_30",
      dailyActivity: "moderate",
      goalId: "fat_loss",
      weightKg: 82,
      daysPerWeek: 4,
    });
    const female = computeAdaptiveNutrition({
      gender: "female",
      femaleStage: "standard",
      ageBracket: "18_30",
      dailyActivity: "moderate",
      goalId: "fat_loss",
      weightKg: 45,
      daysPerWeek: 4,
    });

    expect(male.calories).toBeGreaterThan(female.calories);
    expect(female.calories).toBeGreaterThanOrEqual(1250);
    expect(male.expectedDeltaKg).toBeGreaterThan(female.expectedDeltaKg);
  });

  it("يعطّل عجز حرق الدهون في وضع الحمل الآمن ويرفع السعرات والماء", () => {
    const prenatal = computeAdaptiveNutrition({
      gender: "female",
      femaleStage: "pregnant",
      ageBracket: "31_45",
      dailyActivity: "moderate",
      goalId: "fat_loss",
      weightKg: 66,
      daysPerWeek: 3,
    });

    expect(prenatal.clinical.prenatalMode).toBe(true);
    expect(prenatal.clinical.disableFatLossDeficit).toBe(true);
    expect(prenatal.expectedDeltaKg).toBe(0);
    expect(prenatal.calories).toBeGreaterThanOrEqual(1700);
    expect(Number(prenatal.waterLiters)).toBeGreaterThanOrEqual(2.4);
  });

  it("يضيف بونص السعرات والترطيب ويسقف نزول الوزن لوضع ما بعد الولادة والرضاعة", () => {
    const nursing = computeAdaptiveNutrition({
      gender: "female",
      femaleStage: "postpartum_nursing",
      ageBracket: "31_45",
      dailyActivity: "moderate",
      goalId: "fat_loss",
      weightKg: 75,
      daysPerWeek: 5,
    });

    expect(nursing.clinical.postpartumMode).toBe(true);
    expect(nursing.calories).toBeGreaterThanOrEqual(1800);
    expect(Number(nursing.waterLiters)).toBeGreaterThanOrEqual(2.8);
    expect(nursing.expectedDeltaKg).toBeLessThanOrEqual(2);
  });

  it("يفرض أرضية بروتين 1.6 جم/كجم لفئة +46 ويكيف نمط العمل المكتبي والنشط", () => {
    const senior = computeAdaptiveNutrition({
      gender: "female",
      femaleStage: "standard",
      ageBracket: "46_plus",
      dailyActivity: "desk",
      goalId: "recovery",
      weightKg: 65,
      daysPerWeek: 3,
    });
    const active = computeAdaptiveNutrition({
      gender: "male",
      femaleStage: "standard",
      ageBracket: "18_30",
      dailyActivity: "active",
      goalId: "strength",
      weightKg: 80,
      daysPerWeek: 4,
    });

    expect(senior.proteinGrams).toBe(Math.round(65 * 1.6));
    expect(senior.clinical.deskMobilityBlock).toBe(true);
    expect(senior.clinical.lowImpactPreferred).toBe(true);
    expect(active.calories).toBeGreaterThan(80 * 27);
  });

  it("القيمة الغائبة أو المجهولة لا تُستبدل بافتراضي", () => {
    for (const parse of [parseAgeBracket, parseDailyActivity, parseOnlineGoalId]) {
      for (const raw of [undefined, null, "", "x"]) expect(parse(raw)).toBeUndefined();
    }
    expect(parseAgeBracket("18_30")).toBe("18_30");
    expect(parseDailyActivity("moderate")).toBe("moderate");
  });

  it("يفسر القيم العربية والإنجليزية ويعيد صدى تخصيص واضح", () => {
    expect(parseOnlineGender("أنثى")).toBe("female");
    expect(parseFemaleStage("حامل")).toBe("pregnant");
    expect(parseAgeBracket("46+")).toBe("46_plus");
    expect(parseDailyActivity("عمل مكتبي")).toBe("desk");
    expect(buildPersonalizationEcho("female", "pregnant", "31_45", "desk")).toContain("الحمل");
  });
});
