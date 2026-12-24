import { describe, expect, it } from "vitest";
import { resolveConciergeAnswer as resolve, type ConciergeRequest } from "./smart-concierge";

const cleared = { trainingCleared: true, foodCleared: true };
function resolveConciergeAnswer(req: Partial<ConciergeRequest> & { readonly question: string }) {
  return resolve({ ...cleared, ...req });
}

describe("Zero-Token Smart Concierge engine", () => {
  it("matches pain, meal swaps, and camera privacy instantaneously", () => {
    const pain = resolveConciergeAnswer({ question: "أشعر بألم في الركبة أثناء التمرين" });
    expect(pain.matched).toBe(true);
    if (pain.matched) expect(pain.topicId).toBe("pain_safety");

    const meal = resolveConciergeAnswer({ question: "أحتاج بديل لوجبة الغداء والبروتين" });
    expect(meal.matched).toBe(true);
    if (meal.matched) expect(meal.topicId).toBe("meal_nutrition");

    const cam = resolveConciergeAnswer({ question: "هل تصوير الكاميرا يحفظ الفيديو؟" });
    expect(cam.matched).toBe(true);
    if (cam.matched) expect(cam.topicId).toBe("camera_privacy");
  });

  it.each(["pregnant", "postpartum_nursing"] as const)(
    "القرار 142: الرد العام لصاحبة مرحلة %s يقول إن التمارين متوقفة ولا يوجّه شدة",
    (femaleStage) => {
      const question = "وزني ثابت هذا الأسبوع";
      const res = resolveConciergeAnswer({ question, femaleStage, trainingCleared: false });
      const text = JSON.stringify(res);
      expect(text).toContain("تتوقف التمارين");
      expect(text).not.toMatch(/الشدة|خفيفة/u);
    },
  );

  it.each([
    ["حامل", { femaleStage: "pregnant" }],
    ["إصابة", {}],
    ["فحص بلا إجابة", { femaleStage: undefined }],
  ] as const)("ثبات الوزن، %s: لا مسح كاميرا ولا رفع حرق، ويبقى القياس", (_name, facts) => {
    const question = "وزني ثابت";
    const blocked = resolveConciergeAnswer({ question, ...facts, trainingCleared: false });
    expect(blocked.matched && blocked.stepsAr).toHaveLength(1);
    expect(JSON.stringify(blocked)).toContain("قِس وزنك");
    expect(JSON.stringify(blocked)).not.toMatch(/تقييم الجسم|معدل الحرق/u);
    const open = resolveConciergeAnswer({ question });
    expect(open.matched && open.stepsAr).toHaveLength(3);
  });

  it("ثبات الوزن لمن طعامه غير مجتاز: لا يُطلب منه إتمام هدف بروتين وماء لا يراه", () => {
    const res = resolveConciergeAnswer({ question: "وزني ثابت", foodCleared: false });
    expect(res.matched && res.stepsAr).toHaveLength(2);
    expect(JSON.stringify(res)).toContain("تقييم الجسم");
    expect(JSON.stringify(res)).not.toMatch(/البروتين|الماء/u);
  });

  it("القرار 142: من تسأل عن الحمل قبل تسجيله لا تتلقى إرشاد تمرين", () => {
    const res = resolveConciergeAnswer({ question: "أنا حامل" });
    expect(res).toMatchObject({ matched: true, topicId: "pregnancy_maternal" });
    expect(JSON.stringify(res)).toContain("تتوقف التمارين");
    expect(JSON.stringify(res)).not.toMatch(/الشدة|الاستلقاء|الثلث|الآمن/u);
  });

  it("returns matched=false for unrelated custom queries so human coach handles it", () => {
    const res = resolveConciergeAnswer({ question: "هل يوجد فرع جديد في أبها؟" });
    expect(res.matched).toBe(false);
  });

  it("EA-024: لا يسمّي طعامًا عند حساسية أو عدم تحمّل", () => {
    const res = resolveConciergeAnswer({
      question: "أحتاج بديل لوجبة الغداء والبروتين",
      foodCleared: false,
    });
    expect(res).toEqual({ matched: false, withheld: "food" });
  });

  it.each([
    "أشعر بألم في الركبة",
    "أحتاج جهاز بديل في البيت",
    "أنا حامل",
    "أفضل توقيت في رمضان والسفر",
  ])("لا يصف تمرينًا لمن لم يجتز بوابة السلامة: %s", (question) => {
    const res = resolveConciergeAnswer({ question, trainingCleared: false });
    expect(res).toEqual({ matched: false, withheld: "training" });
  });
});
