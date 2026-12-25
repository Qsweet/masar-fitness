import type { Slide, SlideImage, SlideTexts } from "@masar/domain";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { defaultDictionary } from "@/i18n/dictionaries";
import { SlideItem } from "./slide-item";

const IMAGE: SlideImage = {
  id: "photo",
  hash: "a".repeat(64),
  width: 1600,
  height: 900,
  widths: [640],
  blur: "",
  color: "#000000",
};
const TEXTS: SlideTexts = { eyebrow: "", title: "عنوان", subtitle: "سطر", cta: "" };
const SLIDE: Slide = {
  id: "slide",
  desktop: IMAGE,
  mobile: null,
  decorative: true,
  alt: { ar: "", en: "" },
  texts: { ar: TEXTS, en: TEXTS },
  link: { kind: "none" },
  clickTarget: "button",
  active: true,
  startsAt: null,
  endsAt: null,
};

function render(slide: Slide): string {
  return renderToStaticMarkup(
    createElement(SlideItem, {
      slide,
      index: 0,
      total: 5,
      locale: "ar",
      labels: defaultDictionary("ar").slider,
    }),
  );
}

describe("شريحة الشريط", () => {
  it("نصها فوق الصورة على سطح داكن في المظهرين", () => {
    expect(render(SLIDE)).toMatch(/data-surface="dark"[^>]*><h3[^>]*>عنوان<\/h3>/);
  });

  it("شريحة فيها نص مقسومة، ورقمها من عددها زخرفة يتخطاها قارئ الشاشة", () => {
    const html = render(SLIDE);
    expect(html).toMatch(/^<div class="[^"]*split[^"]*"/);
    expect(html).toMatch(
      /<p class="[^"]*counter[^"]*" aria-hidden="true"><span dir="ltr"><b>01<\/b> \/ 05/,
    );
  });

  it("شريحة بلا نص صورة كاملة: لا تقسيم ولا رقم", () => {
    const empty: SlideTexts = { eyebrow: "", title: "", subtitle: "", cta: "" };
    const html = render({ ...SLIDE, texts: { ar: empty, en: empty } });
    expect(html).not.toMatch(/split|counter/);
  });
});
