import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PageIntro } from "@/components/page-intro";
import { SITE_SETTING_DEFAULTS } from "@/config/site-settings";
import { ratingLine } from "@/content/site/rating-line";
import { defaultDictionary } from "@/i18n/dictionaries";
import { RatingLine } from "./rating-line";

const D = SITE_SETTING_DEFAULTS;
const ar = defaultDictionary("ar");

/** ما يدخله المالك في اللوحة؛ الافتراضي في الكود مطفأ وفارغ. */
const OWNER = { ...D["club.rating"], showLine: true, value: "4.5", count: "1903" };

function view(rating: Partial<(typeof D)["club.rating"]>) {
  return ratingLine(
    { "club.rating": { ...OWNER, ...rating }, "club.contact": D["club.contact"] },
    ar,
  );
}

function intro(rating: Partial<(typeof D)["club.rating"]>): string {
  return renderToStaticMarkup(
    createElement(
      PageIntro,
      { title: "الاشتراكات", lead: "وصف" },
      createElement(RatingLine, { line: view(rating), className: "x" }),
    ),
  );
}

/** القرار 165: السطر يُرسم كاملًا أو لا يُرسم منه شيء، فلا غلاف فارغ ولا نجمة بلا نص. */
describe("مكوّن سطر تقييم Google", () => {
  it("بما يدخله المالك: فقرة واحدة فيها رابط ملف النادي بالنص الذي أقرّه", () => {
    const html = renderToStaticMarkup(createElement(RatingLine, { line: view({}) }));
    expect(html.match(/data-testid="rating-line"/g)).toHaveLength(1);
    expect(html).toContain("<span>4.5 في جوجل · عدد التقييمات 1,903</span>");
    expect(html).toContain(`href="${D["club.contact"].mapUrl}"`);
    expect(html).toContain('rel="noopener"');
    expect(html).toContain('aria-hidden="true"');
  });

  it("لا يرسم شيئًا والمفتاح مطفأ أو الرقمان فارغان أو غير صالحين", () => {
    const hidden = [
      D["club.rating"],
      { showLine: false },
      { value: "", count: "" },
      { value: "" },
      { count: "" },
      { value: "5.1" },
      { count: "0" },
    ];
    for (const rating of hidden) {
      expect(renderToStaticMarkup(createElement(RatingLine, { line: view(rating) }))).toBe("");
    }
  });

  it("رأس الصفحة بلا سطر هو نفسه بلا أبناء: لا غلاف فارغ يبقى مكانه", () => {
    const bare = renderToStaticMarkup(
      createElement(PageIntro, { title: "الاشتراكات", lead: "وصف" }),
    );
    expect(intro({ showLine: false })).toBe(bare);
    expect(intro({ value: "", count: "" })).toBe(bare);
    expect(intro({})).not.toBe(bare);
    expect(intro({ showLine: false })).not.toContain("rating-line");
    expect(intro({ showLine: false })).not.toMatch(/<p[^>]*>\s*<\/p>/);
  });
});
