import { describe, expect, it } from "vitest";
import { parseSaudiMobile } from "../saudi-mobile";
import { TRIAL_PASS_PATTERN, trialPassCode } from "./trial-pass";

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
