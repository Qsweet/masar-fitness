import { describe, expect, it } from "vitest";
import { SETTINGS } from "@masar/domain";
import { SITE_SETTING_DEFAULTS } from "@/config/site-settings";
import { defaultDictionary } from "@/i18n/dictionaries";
import { ratingCountForm, ratingLine } from "./rating-line";

const D = SITE_SETTING_DEFAULTS;
const ar = defaultDictionary("ar");
const en = defaultDictionary("en");
const MAP = "https://maps.app.goo.gl/YBbFEXF2StKmbn137";

type Rating = (typeof D)["club.rating"];

function line(rating: Partial<Rating>, locale: "ar" | "en" = "ar", mapUrl = MAP) {
  const settings = {
    "club.rating": { ...D["club.rating"], ...rating },
    "club.contact": { ...D["club.contact"], mapUrl },
  };
  return ratingLine(settings, locale === "ar" ? ar : en);
}

describe("سطر تقييم Google (القرار 165)", () => {
  it("الافتراضي بالصيغتين اللتين أقرّهما المالك، رابطًا إلى ملف النادي على Google", () => {
    expect(line({})).toEqual({
      text: "4.5 في جوجل · عدد التقييمات 1,903",
      href: MAP,
      newTab: "(يفتح في لسان جديد)",
    });
    expect(line({}, "en")).toEqual({
      text: "4.5 from 1,903 Google reviews",
      href: MAP,
      newTab: "(opens in a new tab)",
    });
  });

  it("الأرقام لاتينية بفواصل الآلاف في اللغتين، والتقييم بخانته العشرية كما أُدخل", () => {
    expect(line({ value: "5.0", count: "12345" })?.text).toBe("5.0 في جوجل · عدد التقييمات 12,345");
    expect(line({ value: "4.0", count: "1234567" }, "en")?.text).toBe(
      "4.0 from 1,234,567 Google reviews",
    );
    expect(line({ count: "999" })?.text).not.toMatch(/[\u0660-\u0669]/);
  });

  it("النص العربي الذي أقرّه المالك واحد لكل عدد، والرقمان من الإعداد لا من القاموس", () => {
    const cases: readonly (readonly [string, string, string])[] = [
      ["4.5", "1", "4.5 في جوجل · عدد التقييمات 1"],
      ["4.5", "2", "4.5 في جوجل · عدد التقييمات 2"],
      ["4.5", "10", "4.5 في جوجل · عدد التقييمات 10"],
      ["4.5", "100", "4.5 في جوجل · عدد التقييمات 100"],
      ["4.6", "1900", "4.6 في جوجل · عدد التقييمات 1,900"],
      ["1.0", "2011", "1.0 في جوجل · عدد التقييمات 2,011"],
    ];
    for (const [value, count, text] of cases) {
      expect(line({ value, count })?.text, count).toBe(text);
    }
    for (const form of [ar.reviews.line.one, ar.reviews.line.other, en.reviews.line.other]) {
      expect(form).toContain("{value}");
      expect(form).toContain("{count}");
      expect(form).not.toMatch(/\d/);
    }
  });

  it("الفاصل «·» بين عبارتين عربيتين والرقمان في طرفي النص، فلا يحتاج عزل اتجاه في صفحة RTL", () => {
    const text = line({})?.text ?? "";
    expect(text.split(" · ")).toEqual(["4.5 في جوجل", "عدد التقييمات 1,903"]);
    // لا علامات اتجاه مخفية في النص: يُنسخ ويُقرأ كما كُتب
    expect(text).not.toMatch(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/);
  });

  it("الإنجليزية مفرد للواحد وجمع لغيره", () => {
    expect([1, 2, 10, 11, 100, 1903].map((count) => ratingCountForm(count))).toEqual([
      "one",
      "other",
      "other",
      "other",
      "other",
      "other",
    ]);
    expect(line({ count: "1" }, "en")?.text).toBe("4.5 from 1 Google review");
    for (const count of ["2", "7", "45", "100"]) {
      expect(line({ count }, "en")?.text, count).toBe(`4.5 from ${count} Google reviews`);
    }
  });

  it("يغيب حين يطفئه المالك، والشارة لا تفعّله", () => {
    expect(line({ showLine: false })).toBeNull();
    expect(line({ showLine: false, show: true })).toBeNull();
    expect(line({ showLine: true, show: false, asOf: "" })).not.toBeNull();
  });

  it("يغيب بتقييم أو عدد غير صالح أو ناقص", () => {
    for (const value of ["", "0.9", "5.1", "6.0", "4", "4.55", "4,5", "abc", "-4.5"]) {
      expect(line({ value }), `value ${value}`).toBeNull();
    }
    for (const count of ["", "0", "-5", "1.5", "1,903", "abc", "007", "99999999999999999999"]) {
      expect(line({ count }), `count ${count}`).toBeNull();
    }
    expect(line({ value: "1.0", count: "1" })).not.toBeNull();
    expect(line({ value: "5.0" })).not.toBeNull();
  });

  it("إعداد محفوظ فارغًا قبل هذا الحقل (كما قد يكون على الإنتاج) يُقرأ ولا يُرسم له سطر", () => {
    const stored = SETTINGS["club.rating"].read({ show: false, value: "", count: "", asOf: "" });
    expect(stored).not.toBeNull();
    expect(line(stored ?? {})).toBeNull();
    const withFlag = SETTINGS["club.rating"].read({
      showLine: true,
      show: false,
      value: "",
      count: "",
      asOf: "",
    });
    expect(line(withFlag ?? {})).toBeNull();
    expect(line({ value: "4.5", count: "" })).toBeNull();
    expect(line({ value: "", count: "1903" })).toBeNull();
  });

  it("يغيب بلا رابط خرائط Google صالح", () => {
    expect(line({}, "ar", "")).toBeNull();
    expect(line({}, "ar", "https://example.com/maps")).toBeNull();
    expect(line({}, "ar", "https://www.google.com/url?q=https://example.com")).toBeNull();
    expect(line({}, "ar", "https://www.google.com/maps/place/x")?.href).toBe(
      "https://www.google.com/maps/place/x",
    );
  });
});
