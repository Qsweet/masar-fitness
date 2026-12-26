import { TRIAL_GOALS, TRIAL_SLOTS } from "@masar/domain";
import { describe, expect, it } from "vitest";
import {
  TRIAL_GOAL_LABELS,
  TRIAL_GOAL_ORDER,
  TRIAL_SLOT_LABELS,
  TRIAL_SLOT_ORDER,
} from "./trial-options";

describe("قائمتا نموذج التجربة", () => {
  it("الترتيب المحلي هو مفاتيح النطاق بترتيبها، ولكل مفتاح نصه باللغتين", () => {
    expect(TRIAL_GOAL_ORDER).toEqual(TRIAL_GOALS);
    expect(TRIAL_SLOT_ORDER).toEqual(TRIAL_SLOTS);
    for (const locale of ["ar", "en"] as const) {
      expect(Object.keys(TRIAL_GOAL_LABELS[locale])).toEqual([...TRIAL_GOALS]);
      expect(Object.keys(TRIAL_SLOT_LABELS[locale])).toEqual([...TRIAL_SLOTS]);
    }
  });
});
