import { describe, expect, it } from "vitest";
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
      text: "4.5 من 1,903 تقييمًا في جوجل",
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
    expect(line({ value: "5.0", count: "12345" })?.text).toBe("5.0 من 12,345 تقييمًا في جوجل");
    expect(line({ value: "4.0", count: "1234567" }, "en")?.text).toBe(
      "4.0 from 1,234,567 Google reviews",
    );
    expect(line({ count: "999" })?.text).not.toMatch(/[\u0660-\u0669]/);
  });

  it("المعدود العربي يطابق عدده", () => {
    const cases: readonly (readonly [string, string])[] = [
      ["1", "4.5 من تقييم واحد في جوجل"],
      ["2", "4.5 من تقييمين في جوجل"],
      ["3", "4.5 من 3 تقييمات في جوجل"],
      ["10", "4.5 من 10 تقييمات في جوجل"],
      ["11", "4.5 من 11 تقييمًا في جوجل"],
      ["99", "4.5 من 99 تقييمًا في جوجل"],
      ["100", "4.5 من 100 تقييم في جوجل"],
      ["101", "4.5 من 101 تقييمًا في جوجل"],
      ["111", "4.5 من 111 تقييمًا في جوجل"],
      ["1000", "4.5 من 1,000 تقييم في جوجل"],
      ["1900", "4.5 من 1,900 تقييم في جوجل"],
      ["1903", "4.5 من 1,903 تقييمًا في جوجل"],
      ["1950", "4.5 من 1,950 تقييمًا في جوجل"],
      ["2000", "4.5 من 2,000 تقييم في جوجل"],
      ["2011", "4.5 من 2,011 تقييمًا في جوجل"],
    ];
    for (const [count, text] of cases) {
      expect(line({ count })?.text, count).toBe(text);
    }
  });

  it("صيغة المعدود بعدده، والإنجليزية مفرد وجمع", () => {
    expect([1, 2, 3, 10, 11, 99, 100, 1903, 2000].map((count) => ratingCountForm(count))).toEqual([
      "one",
      "two",
      "few",
      "few",
      "many",
      "many",
      "round",
      "many",
      "round",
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

  it("يغيب بلا رابط خرائط Google صالح", () => {
    expect(line({}, "ar", "")).toBeNull();
    expect(line({}, "ar", "https://example.com/maps")).toBeNull();
    expect(line({}, "ar", "https://www.google.com/url?q=https://example.com")).toBeNull();
    expect(line({}, "ar", "https://www.google.com/maps/place/x")?.href).toBe(
      "https://www.google.com/maps/place/x",
    );
  });
});
