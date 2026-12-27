import { describe, expect, it } from "vitest";
import { EMPTY_COMPLAINT_VALUES } from "./form-state";
import { parseComplaint, parseTrack, readComplaintValues } from "./schema";

const VALID = {
  ...EMPTY_COMPLAINT_VALUES,
  category: "pool",
  description: "سطر أول\nسطر ثانٍ",
  name: "عميل اختبار",
  mobile: "0512345678",
};

describe("نموذج الشكوى (القرار 185)", () => {
  it("الاختياري الفارغ null، والجوال E.164، والأسطر محفوظة", () => {
    expect(parseComplaint(VALID)).toEqual({
      ok: true,
      value: {
        category: "pool",
        description: "سطر أول\nسطر ثانٍ",
        name: "عميل اختبار",
        mobile: "+966512345678",
        email: null,
        relatedNumber: null,
      },
    });
  });

  it("كل الأخطاء معًا، كلٌّ بجانب حقله", () => {
    const parsed = parseComplaint({
      category: "refund",
      description: "\u200b \n",
      name: " ",
      mobile: "123",
      email: "x@",
      relatedNumber: "9".repeat(41),
    });
    expect(parsed).toEqual({
      ok: false,
      errors: {
        category: "category_required",
        description: "description_required",
        name: "name_required",
        mobile: "mobile_invalid",
        email: "email_invalid",
        relatedNumber: "related_long",
      },
    });
  });

  it("النص الطويل يُرفض ولا يُقص بصمت، والمحارف المؤذية تُنظَّف", () => {
    const long = parseComplaint({ ...VALID, description: "أ".repeat(2_001) });
    expect(long).toEqual({ ok: false, errors: { description: "description_long" } });
    const cleaned = parseComplaint({ ...VALID, description: "نص\u0000 \u202eمقلوب" });
    expect(cleaned.ok && cleaned.value.description).toBe("نص مقلوب");
  });

  it("نهاية السطر كما يرسلها المتصفح محرف واحد: نص بحد 2000 لا يُرفض", () => {
    const form = new FormData();
    for (const [name, value] of Object.entries(VALID)) {
      form.set(name, value);
    }
    form.set("description", `${"أ".repeat(1_000)}\r\n${"ب".repeat(999)}`);
    expect(parseComplaint(readComplaintValues(form)).ok).toBe(true);
  });

  it("المتابعة: خطأ الشكل بجانب حقله", () => {
    expect(parseTrack({ reference: "x", mobile: "05" })).toEqual({
      ok: false,
      errors: { reference: "reference_invalid", mobile: "mobile_invalid" },
    });
    expect(parseTrack({ reference: "cmp 01ab cdef 9xyz", mobile: "0512345678" })).toEqual({
      ok: true,
      reference: "CMP-01AB-CDEF-9XYZ",
      mobile: "+966512345678",
    });
  });
});
