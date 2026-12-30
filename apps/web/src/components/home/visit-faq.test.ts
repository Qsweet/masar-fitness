import { describe, expect, it } from "vitest";
import { SITE_SETTING_DEFAULTS } from "@/config/site-settings";
import { defaultDictionary } from "@/i18n/dictionaries";
import { hoursView } from "./hours-view";
import { visitFaq } from "./visit-faq";

const TODAY = "2026-12-30";
const HOURS = SITE_SETTING_DEFAULTS["club.hours"];

function entries(hours = HOURS, passes: readonly string[] = []) {
  const dictionary = defaultDictionary("ar");
  const view = hoursView(hours, dictionary, "ar", TODAY);
  return visitFaq({ dictionary, locale: "ar", hours, today: TODAY, view, passes });
}

describe("visitFaq", () => {
  it("جواب ما بعد منتصف الليل يذكر أوقات المسبح منفصلة", () => {
    expect(entries()[0]?.answer).toContain("وللمسبح أوقاته: السبت");
  });

  it("إن صار النادي يغلق عند منتصف الليل أو قبله اختفى السؤال", () => {
    const gym = { ...HOURS.gym, satThu: { ...HOURS.gym.satThu, closes: "00:00" } };
    const questions = entries({ ...HOURS, gym }).map((entry) => entry.question);
    expect(questions.some((question) => question.includes("منتصف الليل"))).toBe(false);
    expect(questions).toHaveLength(2);
  });

  it("سؤال التذاكر يظهر وتذكرة معروضة وحدها، بلا قالب غير مملوء", () => {
    expect(entries()).toHaveLength(3);
    const shown = entries(HOURS, ["تذكرة يوم", "تذكرة أسبوع"]);
    expect(shown.at(-1)?.answer).toContain("تذكرة يوم وتذكرة أسبوع");
    expect(JSON.stringify(shown)).not.toMatch(/[{]\w+[}]/u);
  });
});
