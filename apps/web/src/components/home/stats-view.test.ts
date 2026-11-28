import { describe, expect, it } from "vitest";
import { defaultDictionary } from "@/i18n/dictionaries";
import { ratingView } from "./home-view";
import { starsFillRatio, statViews } from "./stats-view";

describe("statViews", () => {
  const ar = defaultDictionary("ar");
  const views = statViews(ar, ratingView(ar, "ar"));

  it("أربع خانات بقيمها من المصدر القائم كما هي، بلا رقم جديد", () => {
    expect(views.map((view) => [view.id, view.text])).toEqual([
      ["founded", "2018"],
      ["rating", "4.5"],
      ["reviews", "1,841"],
      ["machines", "60"],
    ]);
  });

  it("السنة ثابتة لا تُعدّ من الصفر، والبقية تُعدّ إلى قيمتها بخاناتها", () => {
    expect(views.map((view) => view.count)).toEqual([
      null,
      { to: 4.5, decimals: 1 },
      { to: 1841, decimals: 0 },
      { to: 60, decimals: 0 },
    ]);
  });

  it("علامة «+» منفصلة عن الرقم بموضعها في كل لغة", () => {
    expect(views[3]).toMatchObject({ prefix: "+", suffix: "" });
    const en = defaultDictionary("en");
    expect(statViews(en, ratingView(en, "en"))[3]).toMatchObject({ prefix: "", suffix: "+" });
  });

  it("خانتا Google وحدهما تحملان وسم المصدر", () => {
    expect(views.filter((view) => view.fromGoogle).map((view) => view.id)).toEqual([
      "rating",
      "reviews",
    ]);
  });

  it("امتلاء النجوم 4.5 من 5", () => {
    expect(starsFillRatio()).toBeCloseTo(0.9);
  });
});
