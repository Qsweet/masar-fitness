import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PAYMENT_MARK_IDS } from "@masar/domain";
import { describe, expect, it, vi } from "vitest";
import { PAYMENT_MARKS_DEFAULT } from "@/config/site-settings/club";
import { defaultDictionary } from "@/i18n/dictionaries";
import { BnplLogos } from "./checkout/payment-logos";
import { PaymentMarks, shownPaymentMarks } from "./footer-parts";

/**
 * شعارا تابي وتمارا في التذييل وشرائط الثقة (السلة ونموذج البيانات) يحتاجان مفاتيح المزوّد على الخادم، ولو
 * فعّل المالك الشعار في `club.paymentMarks`: لا يُعرض للزائر مزوّد لن يجده عند الدفع.
 */
// الصور بلا أبعاد خارج بناء Next: يكفي اسم الملف دليلًا على الشعار المرسوم
vi.mock("next/image", () => ({
  default: ({ src }: { readonly src: string }) => createElement("img", { alt: "", src }),
}));
vi.mock("@/assets/payments/mada.svg", () => ({ default: "mada.svg" }));
vi.mock("@/assets/payments/tabby.svg", () => ({ default: "tabby.svg" }));
vi.mock("@/assets/payments/tamara.svg", () => ({ default: "tamara.svg" }));

const ALL_ON = { ...PAYMENT_MARKS_DEFAULT, tabby: true, tamara: true };

function footer(locale: "ar" | "en", tabby: boolean, tamara: boolean): string {
  const dictionary = defaultDictionary(locale);
  return renderToStaticMarkup(
    createElement(PaymentMarks, { marks: ALL_ON, dictionary, bnpl: { tabby, tamara } }),
  );
}

describe("شعارات التقسيط في التذييل", () => {
  it("المالك فعّلها والمفاتيح غائبة: لا تابي ولا تمارا، والباقي كما هو", () => {
    const shown = shownPaymentMarks(ALL_ON, { tabby: false, tamara: false });
    expect(shown).not.toContain("tabby");
    expect(shown).not.toContain("tamara");
    expect(shown).toEqual(shownPaymentMarks(PAYMENT_MARKS_DEFAULT, { tabby: true, tamara: true }));
    for (const locale of ["ar", "en"] as const) {
      expect(footer(locale, false, false)).not.toMatch(/تابي|تمارا|tabby|tamara/iu);
    }
  });

  it("كل مزوّد يظهر شعاره بمفاتيحه وحده", () => {
    expect(footer("ar", true, false)).toContain("تابي");
    expect(footer("ar", true, false)).not.toContain("تمارا");
    expect(footer("en", false, true)).toContain("Tamara");
    expect(footer("en", false, true)).not.toContain("Tabby");
  });

  it("المفاتيح مضبوطة والمالك فعّل الشعارين: يظهران معًا باسميهما وصورتيهما باللغتين", () => {
    expect(shownPaymentMarks(ALL_ON, { tabby: true, tamara: true })).toEqual(
      PAYMENT_MARK_IDS.filter((id) => ALL_ON[id]),
    );
    for (const [locale, names] of [
      ["ar", ["تابي", "تمارا"]],
      ["en", ["Tabby", "Tamara"]],
    ] as const) {
      const out = footer(locale, true, true);
      for (const name of names) {
        expect(out).toContain(name);
      }
      expect(out).toMatch(/tabby\.svg.*tamara\.svg/u);
    }
  });

  it("المفاتيح مضبوطة والمالك لم يفعّل الشعار: لا يظهر", () => {
    const shown = shownPaymentMarks(PAYMENT_MARKS_DEFAULT, { tabby: true, tamara: true });
    expect(shown).not.toContain("tabby");
    expect(shown).not.toContain("tamara");
  });
});

describe("شعارا التقسيط في شرائط الثقة", () => {
  const logos = (tabby: boolean, tamara: boolean): string =>
    renderToStaticMarkup(createElement(BnplLogos, { bnpl: { tabby, tamara } }));

  it("بلا مفاتيح لا يُرسم شيء، وكل شعار يتبع مزوّده", () => {
    expect(logos(false, false)).toBe("");
    expect(logos(true, false)).toContain("tabby.svg");
    expect(logos(true, false)).not.toContain("tamara.svg");
    expect(logos(false, true)).toContain("tamara.svg");
    expect(logos(false, true)).not.toContain("tabby.svg");
    expect(logos(true, true)).toMatch(/tabby\.svg.*tamara\.svg/u);
  });
});
