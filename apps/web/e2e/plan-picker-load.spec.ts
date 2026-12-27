import { expect, test, type Page } from "@playwright/test";
import {
  archiveLeftoverPlans,
  card,
  chooseByCard,
  expectHighlighted,
  choose,
  DEFAULT_PLAN,
  expectSelected,
  highlighted,
  isPhone,
  PLANS,
  radio,
} from "./plan-picker-support";

/**
 * شبكة الاشتراكات عبر دورة حياة الصفحة (القرار 137): قبل الترطيب، والرجوع والتقدم، وبلا JavaScript.
 * في كل حال البطاقة البارزة وزرها الأصفر للراديو المختار نفسه، لا للاختيار الأول من الخادم.
 */
test.beforeAll(archiveLeftoverPlans);

/** يحجز سكربتات الصفحة حتى يُفرج عنها: الصفحة مرسومة بأنماطها وبلا ترطيب. */
async function holdScripts(page: Page): Promise<() => void> {
  let release = (): void => undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(/\/_next\/static\/chunks\/.*\.js$/, async (route) => {
    await gate;
    await route.continue();
  });
  return release;
}

test.describe("شبكة الاشتراكات والتحميل", () => {
  for (const prefix of ["", "/en"]) {
    test(`اختيار قبل اكتمال التحميل يبرز بطاقته ويبقى بعد الترطيب (${prefix || "/ar"})`, async ({
      page,
    }) => {
      const release = await holdScripts(page);
      // سكربتات الصفحة مؤجلة (defer) فتحجب DOMContentLoaded: يكفي وصول الصفحة ورسمها
      await page.goto(`${prefix}/`, { waitUntil: "commit" });
      await expectHighlighted(page, DEFAULT_PLAN.slug);
      await choose(page, PLANS[0].slug);
      // قبل أي JavaScript: الإبراز والزر الأصفر انتقلا مع الراديو
      await expect.poll(() => highlighted(page)).toEqual([PLANS[0].slug]);
      release();
      await page.waitForLoadState("load");
      await expect(radio(page, PLANS[0].slug)).toBeChecked();
      expect(await highlighted(page)).toEqual([PLANS[0].slug]);
      // بعد الترطيب الاختيار ما زال للزائر، والشبكة تعمل: بطاقة أخرى تُختار (بالنقر عليها حيث تظهر)
      await (isPhone(page) ? choose : chooseByCard)(page, PLANS[1].slug);
      await expect.poll(() => highlighted(page)).toEqual([PLANS[1].slug]);
      await expect(radio(page, PLANS[0].slug)).not.toBeChecked();
    });
  }

  test("الرجوع إلى الصفحة يستعيد المدة المختارة وإبرازها", async ({ page }) => {
    await page.goto("/memberships");
    await choose(page, PLANS[0].slug);
    await expectSelected(page, PLANS[0]);
    await card(page, PLANS[0].slug)
      .getByRole("link", { name: /تفاصيل الاشتراك/ })
      .click();
    await expect(page).toHaveURL(/\/memberships\/three-months$/);
    await page.goBack();
    await expectSelected(page, PLANS[0]);
    await page.goForward();
    await expect(page).toHaveURL(/\/memberships\/three-months$/);
  });
});

test.describe("شبكة الاشتراكات بلا JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  for (const path of ["/memberships", "/en/memberships"]) {
    test(`الراديو الأصلي ينقل الإبراز والزر الأصفر بـCSS وحده (${path})`, async ({ page }) => {
      await page.goto(path);
      await expect(radio(page, DEFAULT_PLAN.slug)).toBeChecked();
      await expectHighlighted(page, DEFAULT_PLAN.slug);
      for (const plan of PLANS) {
        await choose(page, plan.slug);
        await expect(page.locator('#plans input[name="plan"]:checked')).toHaveCount(1);
        await expectHighlighted(page, plan.slug);
        await expect(card(page, plan.slug)).toBeVisible();
        await expect(card(page, plan.slug)).toContainText(plan.price);
        await expect(card(page, plan.slug).locator('a[href^="https://wa.me/"]')).toHaveCount(1);
      }
      // الأسهم من المتصفح نفسه، بالاتجاه المرئي للغة الصفحة
      await radio(page, PLANS[0].slug).focus();
      await page.keyboard.press(path.startsWith("/en") ? "ArrowRight" : "ArrowLeft");
      await expect(radio(page, PLANS[1].slug)).toBeChecked();
      await expect.poll(() => highlighted(page)).toEqual([PLANS[1].slug]);
    });
  }
});
