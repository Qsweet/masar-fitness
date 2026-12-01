import { describe, expect, it } from "vitest";
import { buildDailyCoachingBrief, getSessionBiomechanics } from "./coaching-engine";
import type { DigitalTwinMetrics } from "./digital-twin";

const READY_METRICS: DigitalTwinMetrics = {
  acuteLoad: 320,
  sevenDayLoad: 480,
  trainingImpact: 3.1,
  recoveryScore: 84,
  sleepHours: 8,
  muscleSegments: 4,
  acuteBand: "optimal",
  sevenDayBand: "optimal",
  recoveryBand: "ready",
};

const CAUTION_METRICS: DigitalTwinMetrics = {
  acuteLoad: 820,
  sevenDayLoad: 760,
  trainingImpact: 4.6,
  recoveryScore: 42,
  sleepHours: 5.5,
  muscleSegments: 2,
  acuteBand: "high",
  sevenDayBand: "high",
  recoveryBand: "caution",
};

describe("buildDailyCoachingBrief", () => {
  it("prescribes progressive overload when recovery is ready and tracks sequential steps", () => {
    const brief = buildDailyCoachingBrief({
      metrics: READY_METRICS,
      hasSurvey: true,
      hasReadiness: true,
      hasLoggedWorkoutToday: false,
      hasHydrationToday: false,
      completedSessions: 1,
      totalSessions: 3,
    });

    expect(brief.mode).toBe("overload");
    expect(brief.targetRpe).toBe("RPE 7–8");
    expect(brief.steps[0]?.status).toBe("done");
    expect(brief.steps[1]?.status).toBe("active");
    expect(brief.steps[2]?.status).toBe("upcoming");
    expect(brief.completionPercent).toBe(33);
  });

  it("switches to deload when acute load is high or recovery is caution", () => {
    const brief = buildDailyCoachingBrief({
      metrics: CAUTION_METRICS,
      hasSurvey: false,
      hasReadiness: false,
      hasLoggedWorkoutToday: false,
      hasHydrationToday: false,
      completedSessions: 0,
      totalSessions: 3,
    });

    expect(brief.mode).toBe("deload");
    expect(brief.steps[0]?.href).toBe("/online/survey");
    expect(brief.steps[0]?.status).toBe("active");
  });
});

describe("getSessionBiomechanics", () => {
  it("returns distinct biomechanics per session key and falls back safely", () => {
    const balance = getSessionBiomechanics("balance");
    const mobility = getSessionBiomechanics("mobility");
    const fallback = getSessionBiomechanics("custom-unknown-session");

    expect(balance.defaultRestSeconds).toBe(45);
    expect(mobility.defaultRestSeconds).toBe(30);
    expect(fallback.defaultRestSeconds).toBe(60);
    expect(balance.primaryMuscles).not.toBe(mobility.primaryMuscles);
  });
});
