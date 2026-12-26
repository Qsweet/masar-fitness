import { money, type MembershipPlan } from "@masar/domain";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CONTACT_DEFAULT } from "@/config/site-settings/club";
import { defaultDictionary } from "@/i18n/dictionaries";
import { toPlanViews } from "./plan-view";
import { PlansSection } from "./plans-section";

/**
 * ADMIN_A2_SALES §4.3 و§13 (WP7): أرشفة آخر باقة تترك صفحة الاشتراكات بلا باقات. الصفحة لا ترد 404
 * (لا `notFound` على قائمة فارغة) والقسم يعرض حالة فارغة توجّه إلى واتساب بدل محدِّد بلا خيارات.
 * قاعدة اختبارات المتصفح مشتركة بباقات حقيقية، فالحالة تُثبت هنا برسم القسم نفسه.
 */
function render(
  locale: "ar" | "en",
  catalog: readonly MembershipPlan[] = [],
  checkout = false,
): string {
  const dictionary = defaultDictionary(locale);
  const html = renderToStaticMarkup(
    createElement(PlansSection, {
      plans: toPlanViews(catalog, locale, checkout, CONTACT_DEFAULT),
      locale,
      dictionary,
      contact: CONTACT_DEFAULT,
      backdrop: false,
    }),
  );
  // React يرمّز الفاصلة العليا في النص («we'll»)
  return html.replaceAll("&#x27;", "'");
}

describe("قسم الاشتراكات بلا باقات", () => {
  it("حالة فارغة باللغتين برابط واتساب، بلا محدِّد ولا زر شراء", () => {
    for (const locale of ["ar", "en"] as const) {
      const { plans } = defaultDictionary(locale);
      const html = render(locale);
      expect(html).toContain(plans.emptyTitle);
      expect(html).toContain(plans.emptyLead);
      expect(html).toContain(plans.emptyAction);
      expect(html).toContain("wa.me");
      expect(html).not.toContain("<form");
      expect(html).not.toContain('type="radio"');
    }
  });
});

function plan(
  slug: string,
  amountMinor: number,
  paidMonths: number,
  bonusMonths: number,
  benefit = "المسبح",
) {
  const value: MembershipPlan = {
    slug,
    name: { ar: slug, en: slug },
    tier: null,
    summary: { ar: "", en: "" },
    price: money(amountMinor),
    paidMonths,
    bonusMonths,
    benefits: [{ ar: benefit, en: benefit }],
  };
  return value;
}

/** بطاقات الشبكة بترتيبها: معرّف الاشتراك ونص بطاقته كاملًا. */
function cards(html: string): readonly { readonly slug: string; readonly html: string }[] {
  return [...html.matchAll(/<article[^>]*data-plan="([^"]+)"[^>]*>(.*?)<\/article>/gsu)].map(
    (match) => ({ slug: match[1] ?? "", html: match[2] ?? "" }),
  );
}

/** بطاقتا الكتالوج الثنائي بترتيبهما؛ يفشل باسمه إن غابت إحداهما. */
function pair(html: string): readonly [string, string] {
  const [first, second] = cards(html);
  if (first === undefined || second === undefined) {
    throw new Error("expected two plan cards");
  }
  return [first.html, second.html];
}

describe("شبكة البطاقات كما تصل بلا JavaScript (القرار 137)", () => {
  const catalog = [plan("three", 69_900, 3, 1), plan("twelve", 149_900, 12, 2)];

  it("راديو حقيقي لكل اشتراك في مجموعة واحدة باسمها، والأوفر مختار", () => {
    const html = render("ar", catalog);
    expect(html.match(/type="radio"/g)).toHaveLength(2);
    expect(html).toMatch(/<input type="radio"[^>]*checked=""[^>]*value="twelve"/);
    expect(html).not.toMatch(/<input type="radio"[^>]*checked=""[^>]*value="three"/);
    expect(html).toMatch(/<fieldset[^>]*><legend class="sr-only">مدد الاشتراك<\/legend>/);
    expect(html.match(/<input type="radio"[^>]*name="plan"/g)).toHaveLength(2);
  });

  it("بطاقة كاملة لكل اشتراك بترتيب المبدّل: سعرها وسطرها الشهري وشريط أشهرها، وكلها ظاهرة", () => {
    const html = render("ar", catalog);
    expect(cards(html).map((card) => card.slug)).toEqual(["three", "twelve"]);
    const [three, twelve] = pair(html);
    expect(three).toContain("699");
    expect(twelve).toContain("1,499");
    expect(three).toContain("نحو 175 ⃁ شهريًا");
    // التجميد وما يشمله الاشتراك مرة واحدة تحت الشبكة، لا في كل بطاقة (القرار 175)
    expect(html.match(/تجميد 5 أيام لكل شهر مدفوع/g)).toHaveLength(1);
    expect(three + twelve).not.toContain("تجميد");
    expect(twelve).toContain('role="img" aria-label="14 شهرًا، منها شهران مجانًا"');
    expect(three).toContain('role="img" aria-label="4 أشهر، منها شهر مجانًا"');
  });

  it("«الأكثر قيمة» وسطر المقارنة على بطاقة الأوفر وحدها", () => {
    const html = render("ar", catalog);
    const [three, twelve] = pair(html);
    expect(html.match(/الأكثر قيمة/g)).toHaveLength(1);
    expect(twelve).toContain("الأكثر قيمة");
    expect(twelve).toContain("ما يعادل نحو 107\u00a0⃁ شهريًا بدل 175\u00a0⃁ في three");
    expect(three).not.toContain("ما يعادل");
  });

  it("زر شراء كل بطاقة رابط واتساب يسمّي اشتراكها هي، فالشراء صحيح بلا JavaScript", () => {
    for (const card of cards(render("ar", catalog))) {
      const href = /href="(https:\/\/wa\.me\/[^"]*)"/u.exec(card.html)?.[1] ?? "";
      expect(decodeURIComponent(href.replaceAll("&amp;", "&")), card.slug).toContain(card.slug);
    }
  });

  it("الإبراز لا يُكتب في الرسم: لا صنف ولا سمة «مختار» تخالف الراديو قبل الترطيب", () => {
    const html = render("ar", catalog);
    expect(html).not.toContain("data-selected");
    const buttons = cards(html).map(
      (card) => /<a href="https:\/\/wa\.me[^>]*class="([^"]*)"/u.exec(card.html)?.[1],
    );
    expect(buttons[0]).toBeDefined();
    expect(buttons[0]).toBe(buttons[1]);
  });

  it("الشراء الإلكتروني مفتوح: في كل بطاقة نموذج سلة يحمل اشتراكها وحده", () => {
    const html = render("ar", catalog, true);
    for (const card of cards(html)) {
      expect(card.html.match(/<form/g), card.slug).toHaveLength(1);
      expect(card.html, card.slug).toContain(`name="slug" value="${card.slug}"`);
      expect(card.html, card.slug).toContain(">اختر<");
    }
  });

  it("سطر الدفعات لا يُكتب في الشبكة بلا مزوّد تقسيط مفعَّل، ويُكتب من الخادم حين يُفعَّل", () => {
    expect(render("ar", catalog, true)).not.toContain("دفعات");
    const dictionary = defaultDictionary("ar");
    const html = renderToStaticMarkup(
      createElement(PlansSection, {
        plans: toPlanViews(catalog, "ar", true, CONTACT_DEFAULT, { tabby: true, tamara: false }),
        locale: "ar",
        dictionary,
        contact: CONTACT_DEFAULT,
        backdrop: false,
      }),
    );
    const [three, twelve] = pair(html);
    expect(three).toContain("أو 4 دفعات × 174.75 ⃁ عبر تابي");
    expect(twelve).toContain("أو 4 دفعات × 374.75 ⃁ عبر تابي");
  });

  it("«يشمل جميع مرافق النادي» حين تتطابق مزايا الاشتراكات وحدها", () => {
    const { includesAll } = defaultDictionary("ar").plans;
    expect(render("ar", catalog).split(includesAll)).toHaveLength(2);
    const differing = [plan("three", 69_900, 3, 1), plan("twelve", 149_900, 12, 2, "الساونا")];
    expect(render("ar", differing)).not.toContain(includesAll);
  });
});

describe("حالات المبدّل", () => {
  it("اشتراك واحد: بلا مبدّل، وبطاقته بسعره وزره", () => {
    const html = render("ar", [plan("twelve", 149_900, 12, 2)]);
    expect(html).not.toContain('type="radio"');
    expect(html).not.toContain("<fieldset");
    expect(cards(html).map((card) => card.slug)).toEqual(["twelve"]);
    expect(html).toContain("1,499");
    expect(html).toContain("wa.me");
    // اشتراك وحيد لا يقارَن بغيره: يحتفظ بسطر المرافق كما كان قبل الشبكة
    expect(html).toContain(defaultDictionary("ar").plans.includesAll);
  });

  it("الاسم المنطوق للمقطع يشمل الأشهر المجانية، والمدة المكررة يميّزها اسم الاشتراك", () => {
    const html = render("ar", [
      plan("three", 69_900, 3, 1),
      plan("twelve", 149_900, 12, 2),
      plan("twelve-plus", 179_900, 12, 0),
    ]);
    expect(html).toMatch(/3 أشهر<span class="sr-only"> \+ شهر مجانًا<\/span>/);
    // «12 شهرًا» لاشتراكين: تحت كل منهما اسمه، و«3 أشهر» الفريدة بلا اسم
    expect(html).toMatch(
      /12 شهرًا<span class="sr-only"> \+ شهران مجانًا<\/span><\/span><span class="[^"]*">twelve<\/span>/,
    );
    expect(html).toMatch(/12 شهرًا<\/span><span class="[^"]*">twelve-plus<\/span>/);
    expect(html).not.toMatch(/مجانًا<\/span><\/span><span class="[^"]*">three</);
  });
});
