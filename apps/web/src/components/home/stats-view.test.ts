import { describe, expect, it } from "vitest";
import { SITE_SETTING_DEFAULTS } from "@/config/site-settings";
import { defaultDictionary } from "@/i18n/dictionaries";
import { ratingView } from "./home-view";
import { statItems } from "./stats";
import { starsFillRatio, statViews } from "./stats-view";

const D = SITE_SETTING_DEFAULTS;
const ar = defaultDictionary("ar");
const en = defaultDictionary("en");
const RATING = { showLine: false, show: true, value: "4.5", count: "1841", asOf: "2026-11-28" };
const FACTS = { ...D["club.facts"], foundedYear: "2018", machinesOver: "60" };

describe("statViews والإعدادات مُدخلة", () => {
  const rating = ratingView(RATING, ar, "ar");
  const views = statViews({ dictionary: ar, facts: FACTS, rating });

  it("أربع خانات بقيمها من الإعدادات كما هي", () => {
    expect(views.map((view) => [view.id, view.text])).toEqual([
      ["founded", "2018"],
      ["rating", "4.5"],
      ["reviews", "1,841"],
      ["machines", "60"],
    ]);
  });

  it("السنة والتقييم ثابتان (لا قيمة عابرة بجانب النجوم)، والعددان يُعدّان إلى قيمتيهما", () => {
    expect(views.map((view) => view.count)).toEqual([
      null,
      null,
      { to: 1841, decimals: 0 },
      { to: 60, decimals: 0 },
    ]);
  });

  it("علامة «+» منفصلة عن الرقم بموضعها في كل لغة، والنص المجمَّع كما كان", () => {
    expect(views[3]).toMatchObject({ prefix: "+", suffix: "" });
    const english = statViews({
      dictionary: en,
      facts: FACTS,
      rating: ratingView(RATING, en, "en"),
    });
    expect(english[3]).toMatchObject({ prefix: "", suffix: "+" });
    expect(statItems({ dictionary: ar, facts: FACTS, rating }).map((item) => item.value)).toEqual([
      "2018",
      "4.5",
      "1,841",
      "+60",
    ]);
  });

  it("خانتا Google وحدهما تحملان وسم المصدر، والنجوم بنسبة التقييم", () => {
    expect(views.filter((view) => view.fromGoogle).map((view) => view.id)).toEqual([
      "rating",
      "reviews",
    ]);
    expect(rating === null ? 0 : starsFillRatio(rating)).toBeCloseTo(0.9);
  });
});

describe("statViews والإعدادات غائبة", () => {
  it("الافتراضي المنشور: لا تقييم ولا عدد أجهزة، فخانة التأسيس وحدها (والشريط لا يُرسم دون رقمين)", () => {
    expect(ratingView(D["club.rating"], ar, "ar")).toBeNull();
    const views = statViews({ dictionary: ar, facts: D["club.facts"], rating: null });
    expect(views.map((view) => view.id)).toEqual(
      D["club.facts"].foundedYear === "" ? [] : ["founded"],
    );
    expect(views.some((view) => view.fromGoogle)).toBe(false);
  });

  it("كل خانة تغيب بغياب قيمتها وحدها", () => {
    const none = { ...D["club.facts"], foundedYear: "", machinesOver: "" };
    expect(statViews({ dictionary: ar, facts: none, rating: null })).toEqual([]);
    const onlyMachines = statViews({
      dictionary: ar,
      facts: { ...none, machinesOver: "60" },
      rating: null,
    });
    expect(onlyMachines.map((view) => view.id)).toEqual(["machines"]);
    const hidden = ratingView({ ...RATING, show: false }, ar, "ar");
    expect(
      statViews({ dictionary: ar, facts: FACTS, rating: hidden }).map((view) => view.id),
    ).toEqual(["founded", "machines"]);
  });

  it("قيمة ليست عددًا صحيحًا موجبًا تُعرض كما هي ولا تُعدّ، والتقييم غير الرقمي بلا امتلاء", () => {
    const views = statViews({
      dictionary: ar,
      facts: { ...FACTS, machinesOver: "ستون" },
      rating: null,
    });
    expect(views.at(-1)).toMatchObject({ text: "ستون", count: null });
    const odd = ratingView({ ...RATING, value: "x" }, ar, "ar");
    expect(odd === null ? 0 : starsFillRatio(odd)).toBe(0);
  });
});
