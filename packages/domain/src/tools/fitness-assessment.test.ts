import { describe, expect, it } from "vitest";
import { computeFitnessAssessment } from "./fitness-assessment";

describe("computeFitnessAssessment", () => {
  it("computes BMI and fitness index for standard inputs", () => {
    const result = computeFitnessAssessment({
      age: 30,
      weightKg: 75,
      heightCm: 175,
      goal: "weight_loss",
    });

    expect(result.bmi).toBe(24.5);
    expect(result.fitnessIndex).toBeGreaterThanOrEqual(70);
    expect(result.fitnessIndex).toBeLessThanOrEqual(96);
    expect(result.level).toBe("good");
    expect(result.goal).toBe("weight_loss");
  });

  it("clamps extreme values safely without returning NaN", () => {
    const result = computeFitnessAssessment({
      age: Number.NaN,
      weightKg: 999,
      heightCm: 50,
      goal: "rehab",
    });

    expect(Number.isFinite(result.bmi)).toBe(true);
    expect(result.fitnessIndex).toBe(45);
    expect(result.level).toBe("starter");
  });

  it("returns excellent level for optimal athletic profile", () => {
    const result = computeFitnessAssessment({
      age: 24,
      weightKg: 73,
      heightCm: 180,
      goal: "fitness",
    });

    expect(result.bmi).toBe(22.5);
    expect(result.fitnessIndex).toBeGreaterThanOrEqual(82);
    expect(result.level).toBe("excellent");
  });
});
