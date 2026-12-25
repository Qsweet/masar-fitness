import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { defaultDictionary } from "@/i18n/dictionaries";
import { PaymentMethodPicker, visibleMethods } from "./payment-method-picker";

/**
 * صفوف التقسيط في قائمة وسائل الدفع تتبع مفاتيح المزوّد على الخادم كما تتبعها أزرار الدفع: لا صف تابي
 * ولا تمارا ولا وعد دفعات لمزوّد لم يُفعَّل.
 */
// شعارات الصور بلا أبعاد خارج بناء Next، ولا صلة لها بالصفوف
vi.mock("./payment-logos", () => ({
  ...{ ApplePayLogo: () => null, MadaLogo: () => null },
  ...{ TabbyLogo: () => null, TamaraLogo: () => null },
}));

const INSTALMENT_TEXT = /تابي|تمارا|Tabby|Tamara|دفعات|الدفعة الأولى|installments|payments/u;

function keys(tabby: boolean, tamara: boolean): string[] {
  return visibleMethods({ tabby, tamara }).map((method) => method.key);
}

function html(locale: "ar" | "en", tabby: boolean, tamara: boolean): string {
  const labels = defaultDictionary(locale).paymentSelector;
  return renderToStaticMarkup(
    createElement(PaymentMethodPicker, { labels, bnpl: { tabby, tamara } }),
  );
}

describe("صفوف وسائل الدفع حسب تفعيل مزوّدي التقسيط", () => {
  it("المزوّدان مفعّلان: الصفوف الأربعة كما كانت وبترتيبها", () => {
    expect(keys(true, true)).toEqual(["mada", "applePay", "tabby", "tamara"]);
  });

  it("كل مزوّد يظهر صفه وحده", () => {
    expect(keys(true, false)).toEqual(["mada", "applePay", "tabby"]);
    expect(keys(false, true)).toEqual(["mada", "applePay", "tamara"]);
  });

  it.each(["ar", "en"] as const)(
    "بلا مزوّد مفعّل (%s): لا صف تقسيط ولا نص عن الدفعات",
    (locale) => {
      expect(keys(false, false)).toEqual(["mada", "applePay"]);
      const markup = html(locale, false, false);
      expect(markup.match(/role="radio"/gu)).toHaveLength(2);
      expect(markup).not.toMatch(INSTALMENT_TEXT);
    },
  );

  it("المزوّدان مفعّلان: صفّا تابي وتمارا في الصفحة", () => {
    const markup = html("ar", true, true);
    expect(markup.match(/role="radio"/gu)).toHaveLength(4);
    expect(markup).toContain("تابي — 4 دفعات");
    expect(markup).toContain("تمارا — قسّمها على 4");
  });
});
