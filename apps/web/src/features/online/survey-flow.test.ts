import { describe, expect, it } from "vitest";
import { completedSurvey, questions, type Answers } from "./model";
import {
  resolveSurveyStage,
  resumeSurveyStage,
  stageAllowed,
  stageAnswerName,
  stageComplete,
  stageFields,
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
    const current = resumeSurveyStage(legacy, undefined);
    expect(current?.id).toBe("rhythm");
    expect(
      surveyStages.filter((stage) => stageAllowed(stage, legacy, undefined)).map(({ id }) => id),
    ).toEqual(["start", "rhythm"]);
    expect(surveyStageHref(current, true)).toBe("/online/survey/rhythm?from=review");
  });

  it("تعامل الاختيار الفارغ بوصفه تصرفًا محفوظًا وتعيد الملف المكتمل إلى المراجعة", () => {
    const answers: Answers = {
      ...Object.fromEntries(questions.map((question) => [question, []])),
      safety: "لا",
      sex: "female",
      pregnancy: "none",
    };
    const favorite = resolveSurveyStage("favorites");
    expect(favorite).toBeDefined();
    if (favorite) expect(stageComplete(favorite, answers, undefined)).toBe(true);
    expect(surveyStageHref(resumeSurveyStage(answers, undefined))).toBe("/online/survey/review");
    expect(stageAnswerName("avoid")).toBe("answer:avoid");
  });

  const finish = surveyStages.find(({ id }) => id === "finish");
  if (!finish) throw new Error("finish stage missing");
  const legacy: Answers = {
    ...Object.fromEntries(questions.map((question) => [question, []])),
    safety: "لا",
  };
  delete legacy.sex;
  delete legacy.pregnancy;

  it("EA-004: الجنس يُسأل للجميع، والحمل بعد إجابة «أنثى» أو مرحلة محفوظة", () => {
    expect(resumeSurveyStage(legacy, undefined)?.id).toBe("finish");
    expect(stageFields(finish, legacy, undefined)).toContain("sex");
    expect(stageFields(finish, legacy, undefined)).not.toContain("pregnancy");
    expect(resumeSurveyStage({ ...legacy, sex: "male" }, undefined)).toBeUndefined();

    const woman = { ...legacy, sex: "female" };
    expect(stageFields(finish, woman, undefined)).toContain("pregnancy");
    expect(resumeSurveyStage(woman, undefined)?.id).toBe("finish");
    expect(stageFields(finish, { ...legacy, sex: "male" }, "pregnant")).toContain("pregnancy");
  });

  it.each([
    ["safety", "صياغة قديمة"],
    ["sex", "أنثى"],
    ["pregnancy", "حامل"],
  ])("إجابة سلامة غير معروفة (%s) يُعاد سؤالها ولا تُحسب مكتملة", (key, value) => {
    const answers = { ...legacy, sex: "female", pregnancy: "none", [key]: value };
    expect(resumeSurveyStage(answers, undefined)?.id).toBe("finish");
    expect(completedSurvey(answers, undefined)).toBe(false);
  });
});
