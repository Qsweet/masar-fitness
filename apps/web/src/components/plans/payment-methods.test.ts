import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { defaultDictionary } from "@/i18n/dictionaries";
import { Payment } from "./extras";
import { paymentLead, visiblePaymentRows } from "./payment-methods";

/**
 * قرار المالك «الإخفاء حتى تصل المفاتيح»: قائمة «طرق الدفع» في صفحتي الاشتراكات والباقة لا تسمّي تابي ولا
 * تمارا ولا تذكر الأقساط إلا ومفاتيح المزوّد مضبوطة على الخادم، كما تفعل قائمة الدفع وأزراره.
 */
const LOCALES = ["ar", "en"] as const;
const TABBY = /تابي|Tabby/u;
const TAMARA = /تمارا|Tamara/u;
const INSTALMENT = /تقسيط|أقساط|Instalment/u;

function html(locale: "ar" | "en", tabby: boolean, tamara: boolean): string {
  const dictionary = defaultDictionary(locale);
  return renderToStaticMarkup(createElement(Payment, { dictionary, bnpl: { tabby, tamara } }));
}

function names(locale: "ar" | "en", tabby: boolean, tamara: boolean): string[] {
  const { methods } = defaultDictionary(locale).payment;
  return visiblePaymentRows(methods, { tabby, tamara }).map((row) => row.name);
}

describe.each(LOCALES)("قائمة طرق الدفع حسب تفعيل مزوّدي التقسيط (%s)", (locale) => {
  const { payment } = defaultDictionary(locale);
  const fixed = payment.methods.filter((row) => !("provider" in row)).map((row) => row.name);

  it("علامتا المزوّدين في القاموس: صف لتابي وصف لتمارا لا غير", () => {
    const marked = payment.methods.flatMap((row) => ("provider" in row ? [row.provider] : []));
    expect(marked).toEqual(["tabby", "tamara"]);
    expect(fixed).toHaveLength(3);
  });

  it("لا مزوّد مفعَّل: الوسائل الثابتة وحدها، بلا اسم مزوّد ولا سطر أقساط", () => {
    expect(names(locale, false, false)).toEqual(fixed);
    expect(paymentLead(payment, { tabby: false, tamara: false })).toBeUndefined();
    const out = html(locale, false, false);
    expect(out).not.toMatch(TABBY);
    expect(out).not.toMatch(TAMARA);
    expect(out).not.toMatch(INSTALMENT);
    expect(out).not.toContain(payment.note);
    expect(out).not.toContain('class="lead"');
    for (const name of fixed) {
      expect(out).toContain(name);
    }
  });

  it("تابي وحده: صفه وسطر الأقساط، بلا تمارا", () => {
    const out = html(locale, true, false);
    expect(out).toMatch(TABBY);
    expect(out).not.toMatch(TAMARA);
    expect(out).toContain(payment.note);
    expect(names(locale, true, false)).toHaveLength(fixed.length + 1);
  });

  it("تمارا وحدها: صفها وسطر الأقساط، بلا تابي", () => {
    const out = html(locale, false, true);
    expect(out).toMatch(TAMARA);
    expect(out).not.toMatch(TABBY);
    expect(out).toContain(payment.note);
    expect(names(locale, false, true)).toHaveLength(fixed.length + 1);
  });

  it("المزوّدان مفعّلان: القائمة كاملة بترتيب القاموس وسطر الأقساط", () => {
    expect(names(locale, true, true)).toEqual(payment.methods.map((row) => row.name));
    const out = html(locale, true, true);
    expect(out).toMatch(TABBY);
    expect(out).toMatch(TAMARA);
    expect(out).toContain(payment.note);
  });
});

describe("علامة مزوّد لا يعرفها الكود", () => {
  it("تُخفي صفها ولو فُعِّل المزوّدان", () => {
    const rows = [
      { name: "مدى", note: "بطاقة مدى" },
      { name: "مزوّد آخر", note: "تقسيط", provider: "other" },
    ];
    expect(visiblePaymentRows(rows, { tabby: true, tamara: true })).toEqual([rows[0]]);
  });
});
