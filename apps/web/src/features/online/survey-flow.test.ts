import { describe, expect, it } from "vitest";
import { questions, type Answers } from "./model";
import {
  resolveSurveyStage,
  resumeSurveyStage,
  stageAllowed,
  stageAnswerName,
  stageComplete,
  surveyStageHref,
  surveyStages,
} from "./survey-flow";

describe("رحلة تخصيص يلا ستارت", () => {
  it("تدمج كل سؤال في مرحلة واحدة وتحوّل روابط الأسئلة الرقمية", () => {
    const grouped = surveyStages.flatMap(({ fields }) => fields);
    expect(grouped).toHaveLength(questions.length);
    expect(new Set(grouped)).toEqual(new Set(questions));
    questions.forEach((question, index) => {
      expect(resolveSurveyStage(String(index))?.fields).toContain(question);
    });
    expect(resolveSurveyStage("unknown")).toBeUndefined();
  });

  it("تستأنف مرحلة غير مكتملة حتى مع إجابات قديمة على أسئلة لاحقة", () => {
    const legacy: Answers = { goal: "لياقة", routine: "عمل", wake: "07:00", foods: ["شوفان"] };
    const current = resumeSurveyStage(legacy);
    expect(current?.id).toBe("rhythm");
    expect(surveyStages.filter((stage) => stageAllowed(stage, legacy)).map(({ id }) => id)).toEqual(
      ["start", "rhythm"],
    );
    expect(surveyStageHref(current, true)).toBe("/online/survey/rhythm?from=review");
  });

  it("تعامل الاختيار الفارغ بوصفه تصرفًا محفوظًا وتعيد الملف المكتمل إلى المراجعة", () => {
    const answers: Answers = Object.fromEntries(questions.map((question) => [question, []]));
    const favorite = resolveSurveyStage("favorites");
    expect(favorite).toBeDefined();
    if (favorite) expect(stageComplete(favorite, answers)).toBe(true);
    expect(surveyStageHref(resumeSurveyStage(answers))).toBe("/online/survey/review");
    expect(stageAnswerName("avoid")).toBe("answer:avoid");
  });
});
