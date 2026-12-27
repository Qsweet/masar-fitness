import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import {
  archiveLeftoverPlans,
  buyControl,
  card,
  chooseByCard,
  expectHighlighted,
  choose,
  ctaMessage,
  DEFAULT_PLAN,
  expectSelected,
  isPhone,
  PLANS,
  radio,
  WCAG_22_AA,
} from "./plan-picker-support";

/** قسم الاشتراكات بشبكة البطاقات (القرار 137): الاختيار والإبراز، ولوحة المفاتيح، والوصول. */
test.beforeAll(archiveLeftoverPlans);

test.describe("شبكة الاشتراكات", () => {
  test("الأوفر مختار أولًا، وتبديل المدة ينقل الإبراز والزر الأصفر إلى بطاقتها وحدها", async ({
    page,
  }) => {
    await page.goto("/");
    await expectSelected(page, DEFAULT_PLAN);
    for (const plan of PLANS) {
      await choose(page, plan.slug);
      await expectSelected(page, plan);
    }
  });

  test("كل بطاقة ظاهرة بسعرها ومدتها وأشهرها المجانية وسطر دفعاتها، وزرها يسمّي اشتراكها هي", async ({
    page,
  }) => {
    await page.goto("/memberships");
    await expect(page.locator("#plans article[data-plan]")).toHaveCount(PLANS.length);
    for (const plan of PLANS) {
      const tile = card(page, plan.slug);
      await choose(page, plan.slug);
      await expect(tile).toBeVisible();
      await expect(tile).toContainText(`${plan.price} ⃁`);
      await expect(tile.getByRole("img", { name: plan.duration })).toBeVisible();
      // لا مزوّد تقسيط مفعَّل على هذا الخادم: لا يوعد الزائر بدفعات (السطر يُحسب على الخادم، plan-view.test.ts)
      await expect(tile).not.toContainText("دفعات");
      // الاختيار لا يغيّر زر أي بطاقة: رسالتها باسم اشتراكها مهما كان المختار
      expect(await ctaMessage(page, plan.slug)).toContain(plan.nameAr);
      // الاسم المنطوق لرابط التفاصيل يسمّي الاشتراك (نص لقارئ الشاشة بعد التسمية الظاهرة)
      const details = tile.getByRole("link", { name: /^تفاصيل الاشتراك/ });
      await expect(details).toHaveAttribute("href", `/memberships/${plan.slug}`);
      await expect(details).toContainText(plan.nameAr);
    }
    // شارة «الأكثر قيمة» على بطاقة الأوفر وحدها
    await expect(page.locator("#plans").getByText("الأكثر قيمة", { exact: true })).toHaveCount(1);
    await expect(card(page, DEFAULT_PLAN.slug)).toContainText("الأكثر قيمة");
  });

  test("النقر على بطاقة يختار مدتها، وتبديل الاختيار لا يحرّك البطاقات ولا يغيّر ارتفاعها", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    const boxes = (): Promise<number[][]> =>
      page
        .locator("#plans article[data-plan]")
        .evaluateAll((items: HTMLElement[]) =>
          items.map((item) => [
            item.offsetTop,
            item.offsetLeft,
            item.offsetWidth,
            item.offsetHeight,
          ]),
        );
    const before = await boxes();
    // النقر على عنوان البطاقة (لا زرها) بعد الترطيب: راديوها يُختار وإبرازها يتبعه
    await (isPhone(page) ? choose : chooseByCard)(page, PLANS[0].slug);
    await expectSelected(page, PLANS[0]);
    expect(await boxes()).toEqual(before);
    await choose(page, PLANS[1].slug);
    await expectSelected(page, PLANS[1]);
    expect(await boxes()).toEqual(before);
  });

  test("مع تقليل الحركة: الإبراز ينتقل بلا انتقال لوني مرئي", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await choose(page, PLANS[0].slug);
    await expectHighlighted(page, PLANS[0].slug);
    // انتقالات البطاقة وزرها شبه صفرية (قاعدة تقليل الحركة العامة 0.01ms)
    for (const target of [card(page, PLANS[0].slug), buyControl(page, PLANS[0].slug)]) {
      const duration = await target.evaluate((node) =>
        Math.max(...getComputedStyle(node).transitionDuration.split(",").map(Number.parseFloat)),
      );
      expect(duration).toBeLessThan(0.001);
    }
  });

  test("لوحة المفاتيح: نقطة توقف واحدة، والأسهم بالاتجاه المرئي في العربية والإنجليزية", async ({
    page,
  }) => {
    // الجيران من ترتيب الصفحة نفسها: قاعدة الاختبار المشتركة قد تعرض باقات أندية الاختبار بينها
    const order = (): Promise<string[]> =>
      page
        .locator('#plans input[name="plan"]')
        .evaluateAll((inputs) => inputs.map((input) => (input as HTMLInputElement).value));
    const neighbour = async (slug: string, step: 1 | -1): Promise<string> => {
      const values = await order();
      return values[(values.indexOf(slug) + step + values.length) % values.length] ?? "";
    };
    await page.goto("/");
    await radio(page, "one-year").focus();
    // العربية من اليمين: الترتيب يمضي يسارًا، فالسهم الأيسر يتقدم (ويلتف من الأخير إلى الأول)
    const next = await neighbour("one-year", 1);
    await page.keyboard.press("ArrowLeft");
    await expect(radio(page, next)).toBeFocused();
    await expect(radio(page, next)).toBeChecked();
    await expectHighlighted(page, next);
    await page.keyboard.press("ArrowRight");
    await expect(radio(page, "one-year")).toBeChecked();
    await expectHighlighted(page, "one-year");
    // Tab يغادر المجموعة كلها (نقطة توقف واحدة) إلى زر شراء أول بطاقة ظاهرة
    await page.keyboard.press("Tab");
    const first = isPhone(page) ? "one-year" : ((await order())[0] ?? "");
    await expect(buyControl(page, first)).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(radio(page, "one-year")).toBeFocused();

    await page.goto("/en");
    await radio(page, "one-year").focus();
    const previous = await neighbour("one-year", -1);
    await page.keyboard.press("ArrowLeft");
    await expect(radio(page, previous)).toBeChecked();
    await expectHighlighted(page, previous);
    await page.keyboard.press("ArrowRight");
    await expect(radio(page, "one-year")).toBeChecked();
    await expectHighlighted(page, "one-year");
  });

  test("المبدّل مجموعة راديو باسمها، واسم المقطع المنطوق يشمل الأشهر المجانية", async ({
    page,
  }) => {
    await page.goto("/");
    const group = page.getByRole("group", { name: "مدد الاشتراك" });
    await expect(group.getByRole("radio")).toHaveCount(PLANS.length);
    await expect(group.getByRole("radio", { name: /^3 أشهر \+ شهر مجانًا/ })).toHaveValue(
      "three-months",
    );
    await expect(group.getByRole("radio", { name: /^12 شهرًا \+ شهران مجانًا/ })).toHaveValue(
      "one-year",
    );
    await page.goto("/en");
    await expect(
      page.getByRole("group", { name: "Membership durations" }).getByRole("radio"),
    ).toHaveCount(PLANS.length);
  });

  test("الإنجليزية (LTR): الاختيار والإبراز وزر كل بطاقة كما في العربية", async ({ page }) => {
    await page.goto("/en");
    await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
    await expect(radio(page, DEFAULT_PLAN.slug)).toBeChecked();
    await expectHighlighted(page, DEFAULT_PLAN.slug);
    for (const plan of PLANS) {
      await choose(page, plan.slug);
      await expectHighlighted(page, plan.slug);
      await expect(card(page, plan.slug)).toContainText(plan.price);
      await expect(
        card(page, plan.slug).getByRole("link", { name: "Join via WhatsApp" }),
      ).toHaveAttribute("href", /^https:\/\/wa\.me\//);
    }
    // الشبكة لا تُخرج الصفحة أفقيًا
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
  });

  test("axe نظيف لكل مدة باللغتين", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    for (const prefix of ["", "/en"]) {
      await page.goto(`${prefix}/memberships`.replace(/^\/\//, "/"));
      for (const plan of PLANS) {
        await choose(page, plan.slug);
        await expectHighlighted(page, plan.slug);
        const results = await new AxeBuilder({ page })
          .include("#plans")
          .withTags(WCAG_22_AA)
          .analyze();
        const summary = results.violations.map(
          (violation) =>
            `${violation.id}: ${violation.nodes.map((node) => `${node.target.join(" ")} ${node.failureSummary ?? ""}`).join(" | ")}`,
        );
        expect(summary, `${prefix} ${plan.slug}`).toEqual([]);
      }
    }
  });
});
