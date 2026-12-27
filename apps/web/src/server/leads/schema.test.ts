import { CONTACT_INTERESTS } from "@masar/domain";
import { describe, expect, it } from "vitest";
import { defaultDictionary } from "@/i18n/dictionaries";
import { parseContactLead, parseTrialLead } from "./schema";

const TRIAL = {
  name: "  خالد العتيبي ",
  mobile: "055 123 4567",
  goal: "muscle",
  slot: "morning",
  locale: "ar",
};
const CONTACT = { name: "Sara", mobile: "", interest: "swimming", message: "", locale: "en" };

describe("parseTrialLead", () => {
  it("يقبل ما يرسله النموذج، ويوحّد الجوال ويقصّ أطراف الاسم", () => {
    expect(parseTrialLead(TRIAL)).toEqual({
      ok: true,
      value: { ...TRIAL, name: "خالد العتيبي", mobile: "+966551234567", check: null },
    });
  });

  it.each([
    ["رقم ناقص", "05512"],
    ["رقم غير سعودي", "+14155550100"],
    ["حروف", "abc"],
  ])("جوال مرفوض (%s): سبب `mobile`", (_label, mobile) => {
    expect(parseTrialLead({ ...TRIAL, mobile })).toEqual({ ok: false, reason: "mobile" });
  });

  it.each([
    ["اسم فارغ", { name: "   " }],
    ["اسم أطول من الحد", { name: "م".repeat(81) }],
    ["هدف خارج القائمة", { goal: "حرق الدهون واللياقة" }],
    ["وقت خارج القائمة", { slot: "night" }],
    ["لغة مجهولة", { locale: "fr" }],
    ["جوال أطول من الحد", { mobile: "0".repeat(21) }],
    ["اسم ليس نصًّا", { name: 7 }],
  ])("شكل مرفوض (%s): سبب `input`", (_label, change) => {
    expect(parseTrialLead({ ...TRIAL, ...change })).toEqual({ ok: false, reason: "input" });
  });

  it.each([null, undefined, "نص", 3, []])("مدخل ليس كائنًا (%j) يُرفض", (raw) => {
    expect(parseTrialLead(raw).ok).toBe(false);
  });

  it("محارف التحكم والجدولة في الاسم تُنظَّف ولا تُسقط الطلب", () => {
    expect(parseTrialLead({ ...TRIAL, name: "خالد\t\u0000 العتيبي\u200f" })).toMatchObject({
      ok: true,
      value: { name: "خالد العتيبي" },
    });
  });
});

describe("parseContactLead", () => {
  it("مفاتيح الاهتمام المقبولة هي مفاتيح قائمة النموذج باللغتين", () => {
    for (const locale of ["ar", "en"] as const) {
      expect(Object.keys(defaultDictionary(locale).contact.interests)).toEqual([
        ...CONTACT_INTERESTS,
      ]);
    }
  });

  it("الجوال والرسالة اختياريان: الفارغ null", () => {
    expect(parseContactLead(CONTACT)).toEqual({
      ok: true,
      value: { name: "Sara", mobile: null, interest: "swimming", message: null, locale: "en" },
    });
  });

  it.each([
    ["سعودي", "0551234567", "+966551234567"],
    ["سعودي بأرقام عربية", "٠٥٥١٢٣٤٥٦٧", "+966551234567"],
    ["غير سعودي", "+1 (415) 555-0100", "+14155550100"],
    ["رقم واحد وسط نص", "واتس 0551234567", "+966551234567"],
    ["غير سعودي وسط نص", "tel +44 20 7946 0958", "+442079460958"],
  ])("الجوال (%s) يُحفظ موحَّدًا", (_label, mobile, stored) => {
    expect(parseContactLead({ ...CONTACT, mobile })).toMatchObject({
      ok: true,
      value: { mobile: stored },
    });
  });

  it.each([
    ["رقمان", "0551234 / 0559876"],
    ["رقمان كاملان بمسافة", "0551234567 0561234"],
    ["رقم مقطوع بشرطة مائلة", "055/1234567"],
    ["رقم وتحويلة", "0551234567 ext 12"],
    ["حروف وأرقام قليلة", "x12"],
    ["أقل من خمسة أرقام", "1234"],
    ["نص بلا رقم", "call me"],
    ["مسافات فقط", "   "],
  ])("جوال لا يُقرأ (%s): يُحفظ الاستفسار بلا جوال ولا يُسقط", (_label, mobile) => {
    expect(parseContactLead({ ...CONTACT, mobile })).toMatchObject({
      ok: true,
      value: { name: "Sara", mobile: null, interest: "swimming" },
    });
  });

  it("الرسالة تحتفظ بأسطرها، ومحارف التحكم فيها وفي الاسم تُنظَّف", () => {
    const parsed = parseContactLead({
      ...CONTACT,
      name: "Sara\tAli",
      message: " سطر أول\r\nسطر ثانٍ\u000Bثالث\u0085رابع\u0000 ",
    });
    expect(parsed).toMatchObject({
      ok: true,
      value: { name: "Sara Ali", message: "سطر أول\nسطر ثانٍ\nثالث\nرابع" },
    });
  });

  it.each([
    ["اهتمام خارج القائمة", { interest: "boxing" }],
    ["اهتمام من سلسلة النموذج الأولي", { interest: "toString" }],
    ["رسالة أطول من الحد", { message: "م".repeat(601) }],
    ["اسم فارغ", { name: "" }],
    ["اسم كله محارف تحكم", { name: "\u0000\t" }],
    ["اسم كله حشو لا يُرى", { name: "\u3164\u2800\u200b" }],
  ])("%s يُرفض", (_label, change) => {
    expect(parseContactLead({ ...CONTACT, ...change })).toEqual({ ok: false, reason: "input" });
  });
});
