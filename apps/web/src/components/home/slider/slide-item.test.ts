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

describe("شريحة الشريط", () => {
  it("نصها فوق الصورة على سطح داكن في المظهرين", () => {
    const html = renderToStaticMarkup(
      createElement(SlideItem, {
        slide: SLIDE,
        index: 0,
        total: 1,
        locale: "ar",
        labels: defaultDictionary("ar").slider,
      }),
    );
    expect(html).toMatch(/data-surface="dark"[^>]*><h3[^>]*>عنوان<\/h3>/);
  });
});
