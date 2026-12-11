import { describe, expect, it } from "vitest";
import { resolveConciergeAnswer } from "./smart-concierge";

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

  it("appends maternal safety note when femaleStage is pregnant", () => {
    const res = resolveConciergeAnswer({
      question: "وزني ثابت هذا الأسبوع",
      gender: "female",
      femaleStage: "pregnant",
    });
    expect(res.matched).toBe(true);
    if (res.matched) expect(res.answerAr).toContain("لوضع الحمل");
  });

  it("returns matched=false for unrelated custom queries so human coach handles it", () => {
    const res = resolveConciergeAnswer({ question: "هل يوجد فرع جديد في أبها؟" });
    expect(res.matched).toBe(false);
  });
});
