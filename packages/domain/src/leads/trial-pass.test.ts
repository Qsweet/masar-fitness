import { describe, expect, it } from "vitest";
import { parseSaudiMobile } from "../saudi-mobile";
import {
  leadRetentionCutoff,
  TRIAL_PASS_PATTERN,
  trialPassCode,
  trialPassExpiry,
} from "./trial-pass";

describe("trialPassCode", () => {
  it("البادئة وآخر أربعة أرقام من الجوال، بأي صيغة كُتب", () => {
    for (const typed of ["0551234567", "+966 55 123 4567", "٠٥٥١٢٣٤٥٦٧"]) {
      const mobile = parseSaudiMobile(typed);
      expect(mobile.ok).toBe(true);
      if (mobile.ok) {
        expect(trialPassCode(mobile.value)).toBe("MSR-DAY-4567");
        expect(trialPassCode(mobile.value)).toMatch(TRIAL_PASS_PATTERN);
      }
    }
  });
});

describe("مدد قرار المالك", () => {
  it("التذكرة سبعة أيام، والاحتفاظ 365 يومًا", () => {
    const at = new Date("2026-12-25T10:00:00.000Z");
    expect(trialPassExpiry(at).toISOString()).toBe("2027-01-01T10:00:00.000Z");
    expect(leadRetentionCutoff(at).toISOString()).toBe("2025-12-25T10:00:00.000Z");
  });
});
