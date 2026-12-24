import type { HealthClearance } from "@masar/domain";
import { describe, expect, it } from "vitest";
import { PREGNANCY_ANSWERS } from "@/i18n/dictionaries/health-screening-ar";
import { surveyOptionLabel, surveyText } from "@/i18n/dictionaries/online-ar";
import {
  femaleStageFromAnswers,
  mealsAllowed,
  memberHealthClearance,
  type StoredScreening,
} from "./health-screening";

const man: StoredScreening = {
  answers: { safety: "لا", sex: "male" },
  femaleStage: "standard",
  surveyCompletedAt: new Date(0),
};
const deletedProfile: StoredScreening = {
  answers: {},
  femaleStage: undefined,
  surveyCompletedAt: null,
};

describe("إجابات الاستبيان وبوابة السلامة (EA-004، EA-005)", () => {
  it.each<[string | string[] | undefined, HealthClearance]>([
    ["لا", "cleared"],
    ["نعم", "review"],
    ["أفضل عدم الإجابة", "review"],
    [undefined, "incomplete"],
    ["إجابة قديمة غير معروفة", "incomplete"],
    [["لا"], "incomplete"],
  ])("إجابة الإصابة %s", (safety, expected) => {
    const answers = { sex: "male", ...(safety === undefined ? {} : { safety }) };
    expect(memberHealthClearance({ ...man, answers })).toBe(expected);
  });

  it.each<[string | undefined, HealthClearance]>([
    ["none", "cleared"],
    ["pregnant", "review"],
    ["postpartum", "review"],
    ["undisclosed", "review"],
    [undefined, "incomplete"],
    ["حامل", "incomplete"],
    ["toString", "incomplete"],
  ])("إجابة الحمل %s", (pregnancy, expected) => {
    const answers = {
      safety: "لا",
      sex: "female",
      ...(pregnancy === undefined ? {} : { pregnancy }),
    };
    expect(memberHealthClearance({ ...man, answers })).toBe(expected);
  });

  it("الملف المحذوف ومن لم يُسأل عن جنسه غير مكتملين", () => {
    expect(memberHealthClearance(deletedProfile)).toBe("incomplete");
    expect(memberHealthClearance({ ...man, answers: { safety: "لا" } })).toBe("incomplete");
  });

  it("خيار واحد يفتح في كل سؤال، وكل خيار معروض مفسَّر", () => {
    for (const key of ["safety", "pregnancy"] as const) {
      const states = surveyText[key][1].map((option) =>
        memberHealthClearance({
          ...man,
          answers: { safety: "لا", sex: "female", pregnancy: "none", [key]: option },
        }),
      );
      expect(states.filter((state) => state === "cleared")).toHaveLength(1);
      expect(states).not.toContain("incomplete");
    }
  });

  it("المرحلة تتبع مفتاح الإجابة لا نصها المعروض", () => {
    expect(femaleStageFromAnswers({ pregnancy: "pregnant" })).toEqual({ femaleStage: "pregnant" });
    expect(femaleStageFromAnswers({ pregnancy: "postpartum" })).toEqual({
      femaleStage: "postpartum_nursing",
    });
    expect(femaleStageFromAnswers({ pregnancy: "none" })).toEqual({ femaleStage: "standard" });
    for (const pregnancy of ["undisclosed", "حامل"])
      expect(femaleStageFromAnswers({ pregnancy })).toEqual({});
    expect(femaleStageFromAnswers({})).toEqual({});
    expect(surveyText.pregnancy[1]).toEqual(Object.keys(PREGNANCY_ANSWERS));
    expect(surveyOptionLabel("pregnancy", "pregnant")).toBe(PREGNANCY_ANSWERS.pregnant);
  });

  it("وجبات المصاب مغلقة الآن، والمفتاح يفتحها له وحده", () => {
    const injured = { ...man, answers: { ...man.answers, safety: "نعم" } };
    const pregnant = {
      ...man,
      answers: { safety: "نعم", sex: "female", pregnancy: "pregnant" },
    };
    expect([mealsAllowed(man), mealsAllowed(injured)]).toEqual([true, false]);
    expect(mealsAllowed(injured, false)).toBe(true);
    expect(mealsAllowed(pregnant, false)).toBe(false);
    expect(mealsAllowed(deletedProfile, false)).toBe(false);
  });
});
