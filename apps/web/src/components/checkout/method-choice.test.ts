import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { PayMethod } from "@/config/payments";
import { defaultDictionary } from "@/i18n/dictionaries";
import { MethodChoice } from "./method-choice";
import { toPayView } from "./pay-view";

// شعارات الصور بلا أبعاد خارج بناء Next، ولا صلة لها بالاختيار
vi.mock("./payment-logos", () => ({
  ...{ ApplePayLogo: () => null, MadaLogo: () => null },
  ...{ TabbyLogo: () => null, TamaraLogo: () => null },
}));

const INSTALMENT_TEXT = /تابي|تمارا|Tabby|Tamara/u;

function view(locale: "ar" | "en", tabby: boolean, tamara: boolean) {
  return toPayView({ tabby, tamara }, defaultDictionary(locale));
}

function html(locale: "ar" | "en", tabby: boolean, tamara: boolean, selected: PayMethod) {
  return renderToStaticMarkup(
    createElement(MethodChoice, { view: view(locale, tabby, tamara), selected }),
  );
}

function radios(markup: string): string[] {
  return (markup.match(/<input type="radio"[^>]*>/gu) ?? []).map(
    (input) =>
      `${/value="([^"]+)"/u.exec(input)?.[1] ?? ""}${input.includes("checked") ? "*" : ""}`,
  );
}

describe("طريقة الدفع في صفحة الشراء", () => {
  it("الطرق المفعّلة وحدها: البطاقة أولًا ثم كل مزوّد تقسيط بمفتاحه", () => {
    expect(view("ar", false, false).methods).toEqual(["moyasar"]);
    expect(view("ar", true, false).methods).toEqual(["moyasar", "tabby"]);
    expect(view("ar", false, true).methods).toEqual(["moyasar", "tamara"]);
    expect(view("ar", true, true).methods).toEqual(["moyasar", "tabby", "tamara"]);
  });

  it("اسم مزوّد غير مفعّل لا يُرسل إلى المتصفح أصلًا", () => {
    expect(JSON.stringify(view("ar", false, false))).not.toMatch(INSTALMENT_TEXT);
    expect(Object.keys(view("ar", true, false).names)).toEqual(["moyasar", "tabby"]);
  });

  it.each(["ar", "en"] as const)(
    "البطاقة وحدها (%s): لا اختيار وهمي ولا ذكر للتقسيط، والطريقة حقل مخفي",
    (locale) => {
      const markup = html(locale, false, false, "moyasar");
      expect(radios(markup)).toEqual([]);
      expect(markup).toContain('<input type="hidden" name="method" value="moyasar"/>');
      expect(markup).not.toMatch(INSTALMENT_TEXT);
      expect(markup).toContain(defaultDictionary(locale).onlinePayment.panel.title);
      expect(markup).toContain('id="pay-method-note"');
    },
  );

  it("أكثر من طريقة: أزرار اختيار أصلية باسم method، والبطاقة مختارة", () => {
    const markup = html("ar", true, true, "moyasar");
    expect(radios(markup)).toEqual(["moyasar*", "tabby", "tamara"]);
    expect(markup).toContain('name="method"');
    expect(markup).toContain("اختر طريقة الدفع");
    expect(markup).not.toContain('type="hidden"');
  });

  it("اختيار المحاولة السابقة يعود مع الخطأ، وطريقة لم تعد مفعّلة تعود إلى البطاقة", () => {
    expect(radios(html("ar", true, true, "tamara"))).toEqual(["moyasar", "tabby", "tamara*"]);
    expect(radios(html("ar", true, false, "tamara"))).toEqual(["moyasar*", "tabby"]);
  });
});
