import { describe, expect, it } from "vitest";
import { computeDigitalTwin } from "./digital-twin";

describe("computeDigitalTwin", () => {
  it("computes balanced baseline when no sets or readiness are logged", () => {
    const twin = computeDigitalTwin([], null);
    expect(twin.acuteLoad).toBe(0);
    expect(twin.sevenDayLoad).toBe(0);
    expect(twin.acuteBand).toBe("low");
    expect(twin.recoveryScore).toBeGreaterThanOrEqual(78);
    expect(twin.recoveryBand).toBe("ready");
    expect(twin.muscleSegments).toBeGreaterThanOrEqual(4);
  });

  it("accumulates acute (<=2d) and 7-day workload from logged sets", () => {
    const twin = computeDigitalTwin(
      [
        { reps: 12, weightTenths: 400, rpe: 8, daysAgo: 0 },
        { reps: 10, weightTenths: 200, rpe: 7, daysAgo: 4 },
        { reps: 15, weightTenths: 0, rpe: 6, daysAgo: 9 },
      ],
      { sleepHours: 7.5, soreness: 2, energy: 4 },
    );
    expect(twin.acuteLoad).toBeGreaterThan(0);
    expect(twin.sevenDayLoad).toBeGreaterThan(twin.acuteLoad);
    expect(twin.trainingImpact).toBeGreaterThanOrEqual(1.2);
    expect(twin.recoveryBand).toBe("ready");
  });

  it("drops recovery score to caution when sleep is low and soreness is high", () => {
    const twin = computeDigitalTwin([], { sleepHours: 4.5, soreness: 5, energy: 1 });
    expect(twin.recoveryScore).toBeLessThan(55);
    expect(twin.recoveryBand).toBe("caution");
    expect(twin.muscleSegments).toBeLessThanOrEqual(2);
  });
});
