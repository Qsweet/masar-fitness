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
      value: { ...TRIAL, name: "خالد العتيبي", mobile: "+966551234567" },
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
    ["اسم فيه محرف تحكم", { name: "خالد\u0000" }],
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

  it("جوال سعودي يُوحَّد، وغيره تُحفظ أرقامه كما كُتبت", () => {
    const saudi = parseContactLead({ ...CONTACT, mobile: "0551234567" });
    expect(saudi).toMatchObject({ ok: true, value: { mobile: "+966551234567" } });
    const foreign = parseContactLead({ ...CONTACT, mobile: "+1 (415) 555-0100" });
    expect(foreign).toMatchObject({ ok: true, value: { mobile: "+14155550100" } });
  });

  it("الرسالة تحتفظ بأسطرها", () => {
    const parsed = parseContactLead({ ...CONTACT, message: " سطر أول\nسطر ثانٍ " });
    expect(parsed).toMatchObject({ ok: true, value: { message: "سطر أول\nسطر ثانٍ" } });
  });

  it.each([
    ["جوال بحروف", { mobile: "call me" }, "mobile"],
    ["اهتمام خارج القائمة", { interest: "boxing" }, "input"],
    ["اهتمام من سلسلة النموذج الأولي", { interest: "toString" }, "input"],
    ["رسالة أطول من الحد", { message: "م".repeat(601) }, "input"],
    ["رسالة فيها محرف تحكم", { message: "a\u0000b" }, "input"],
    ["اسم فارغ", { name: "" }, "input"],
  ])("%s يُرفض", (_label, change, reason) => {
    expect(parseContactLead({ ...CONTACT, ...change })).toEqual({ ok: false, reason });
  });
});
