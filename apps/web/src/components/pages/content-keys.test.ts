import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Faq } from "@/components/home/faq";
import { SITE_SETTING_DEFAULTS } from "@/config/site-settings";
import { defaultDictionary } from "@/i18n/dictionaries";

vi.mock("server-only", () => ({}));
vi.mock("@/components/page-shell", () => ({ PageShell: () => null }));
// صور الاختبار بلا محمِّل الصور الثابتة: الصورة ليست موضوع الفحص
vi.mock("next/image", () => ({ default: () => null }));

const { LegalBody } = await import("./legal-page");
const { ProgramBody } = await import("./program-body");
const { programPageView } = await import("./program-view");

/**
 * نص حر يكتبه المالك قد يتكرر (سؤالان بالنص نفسه، سطران متطابقان في جدول، عنوانا قسمين): المفاتيح
 * بالموضع، فلا يحذّر React من مفتاح مكرر ولا يسقط عنصر.
 */
const dictionary = defaultDictionary("ar");

afterEach(() => {
  vi.restoreAllMocks();
});

function renderQuietly(element: Parameters<typeof renderToStaticMarkup>[0]) {
  const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const html = renderToStaticMarkup(element);
  return { html, warnings: errors.mock.calls.map((call) => String(call[0])) };
}

describe("مفاتيح العناصر من نص حر", () => {
  it("سؤالان بالنص نفسه يُرسمان كلاهما بلا تحذير", () => {
    const entry = { question: "هل النادي رجالي فقط؟", answer: "نعم." };
    const { html, warnings } = renderQuietly(
      createElement(Faq, { dictionary, entries: [entry, entry] }),
    );
    expect(html.match(/<details/g)).toHaveLength(2);
    expect(warnings).toEqual([]);
  });

  it("قسمان بعنوان واحد وسطران متطابقان في الصفحة القانونية", () => {
    const section = {
      heading: { ar: "التواصل", en: "Contact" },
      body: { ar: "سطر مكرر.\nسطر مكرر.", en: "" },
    };
    const setting = {
      ...SITE_SETTING_DEFAULTS["legal.terms"],
      intro: { ar: "مقدمة.\nمقدمة.", en: "" },
      sections: [section, section],
    };
    const { html, warnings } = renderQuietly(createElement(LegalBody, { locale: "ar", setting }));
    expect(html.match(/<h2/g)).toHaveLength(2);
    expect(html.match(/سطر مكرر\./g)).toHaveLength(4);
    expect(html.match(/مقدمة\./g)).toHaveLength(2);
    expect(warnings).toEqual([]);
  });

  it("نقطتان بالنص نفسه في صفحة البرنامج", () => {
    const base = programPageView("rehab", {
      dictionary,
      settings: SITE_SETTING_DEFAULTS,
      locale: "ar",
    });
    const view = { ...base, points: ["متابعة مباشرة.", "متابعة مباشرة."] };
    const { html, warnings } = renderQuietly(
      createElement(ProgramBody, { view, guides: [], offer: null, locale: "ar", dictionary }),
    );
    expect(html.match(/متابعة مباشرة\./g)).toHaveLength(2);
    expect(warnings).toEqual([]);
  });
});
