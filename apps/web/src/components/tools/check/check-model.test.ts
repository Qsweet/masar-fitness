import {
  CHECK_DAYS,
  CHECK_GOALS,
  CHECK_OBSTACLES,
  TRIAL_GOALS,
  TRIAL_SLOTS,
  type CheckDays,
} from "@masar/domain";
import { describe, expect, it } from "vitest";
import {
  completeAnswers,
  computeCheck,
  PART_MAX,
  QUESTIONS,
  trialGoalOf,
  weeklySessions,
  type Answers,
} from "./check-model";

const BEST: Answers = {
  goal: "muscle",
  days: "many",
  stairs: "easy",
  sitting: "low",
  obstacle: "time",
  slot: "evening",
};

/** القرار 195: النتيجة من إجابات الحركة وحدها، والمفاتيح هي مفاتيح النطاق. */
describe("اختبر لياقتك", () => {
  it("المفاتيح مطابقة للنطاق، فلا يرفض الخادم إجابة معروضة", () => {
    expect(QUESTIONS.goal).toEqual(CHECK_GOALS);
    expect(QUESTIONS.days).toEqual(CHECK_DAYS);
    expect(QUESTIONS.obstacle).toEqual(CHECK_OBSTACLES);
    expect(QUESTIONS.slot).toEqual(TRIAL_SLOTS);
    for (const goal of CHECK_GOALS) {
      expect(TRIAL_GOALS).toContain(trialGoalOf(goal));
    }
  });

  it("أعلى إجابات 100، وأدناها 20، والحدود لا تُتجاوز", () => {
    expect(computeCheck(BEST)).toMatchObject({ score: 100, band: "ready", gain: "keep" });
    const low = computeCheck({ ...BEST, days: "zero", stairs: "stop", sitting: "high" });
    expect(low).toMatchObject({ score: 20, band: "start", gain: "days" });
    expect(PART_MAX.days + PART_MAX.stairs + PART_MAX.sitting).toBe(100);
  });

  it("الهدف والعائق والوقت لا تغيّر الدرجة، وأسرع مكسب من أضعف جزء", () => {
    const other = { ...BEST, goal: "fat_loss", obstacle: "boredom", slot: "morning" } as const;
    expect(computeCheck(other).score).toBe(computeCheck(BEST).score);
    expect(computeCheck({ ...BEST, sitting: "high" }).gain).toBe("sitting");
    expect(computeCheck({ ...BEST, stairs: "stop" }).gain).toBe("stairs");
  });

  it("زيادة التمرين لا تُنقص الدرجة، ولا نتيجة قبل اكتمال الإجابات", () => {
    const scores = CHECK_DAYS.map((days: CheckDays) => computeCheck({ ...BEST, days }).score);
    expect(scores).toEqual([...scores].sort((a, b) => a - b));
    expect(completeAnswers({ goal: "muscle", days: "many" })).toBeNull();
    expect(completeAnswers(BEST)).toEqual(BEST);
  });

  it("من لا يتمرن أو يتوقف على الدرج يبدأ بحصتين لا بأربع", () => {
    expect(weeklySessions({ days: "zero", stairs: "easy" })[0]).toBe("two");
    expect(weeklySessions({ days: "many", stairs: "stop" })[0]).toBe("two");
    expect(weeklySessions({ days: "many", stairs: "easy" })[0]).toBe("four");
  });
});
