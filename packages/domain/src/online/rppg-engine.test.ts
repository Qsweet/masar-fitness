import { describe, expect, it } from "vitest";
import {
  evaluateRppgBuffer,
  finalizeRppgReadiness,
  validateRoiLighting,
  type RgbSample,
} from "./rppg-engine";

function makeSyntheticPulse(targetBpm: number, count: number, fsHz = 15): RgbSample[] {
  const freq = targetBpm / 60;
  const samples: RgbSample[] = [];
  for (let i = 0; i < count; i += 1) {
    const tSec = i / fsHz;
    const pulse = Math.sin(2 * Math.PI * freq * tSec);
    samples.push({
      tMs: Math.round(tSec * 1000),
      r: 150 + pulse * 0.4,
      g: 120 + pulse * 1.4,
      b: 105 + pulse * 0.2,
    });
  }
  return samples;
}

describe("POS rPPG heart rate & HRV engine", () => {
  it("recovers accurate BPM from synthetic 72 BPM skin RGB pulse", () => {
    const samples = makeSyntheticPulse(72, 180, 15);
    const live = evaluateRppgBuffer(samples);
    expect(live.bpm).not.toBeNull();
    expect(Math.abs((live.bpm ?? 0) - 72)).toBeLessThanOrEqual(2);

    const report = finalizeRppgReadiness(samples);
    expect(report).not.toBeNull();
    expect(report?.readinessScore).toBeGreaterThanOrEqual(40);
  });

  it("rejects covered/dark lens, blank gray wall, and excessive head motion (Skeptic-Sami guard)", () => {
    expect(validateRoiLighting({ tMs: 0, r: 10, g: 12, b: 10 }, null).ok).toBe(false);
    expect(validateRoiLighting({ tMs: 0, r: 140, g: 140, b: 140 }, null).ok).toBe(false);
    expect(
      validateRoiLighting({ tMs: 66, r: 165, g: 170, b: 110 }, { tMs: 0, r: 150, g: 120, b: 110 })
        .ok,
    ).toBe(false);
  });
});
