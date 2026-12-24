import AxeBuilder from "@axe-core/playwright";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { THEME_COOKIE } from "../src/config/theme";
import { paintedContrast } from "./contrast-support";

/** الوضع النهاري: a11y.spec.ts يفحص الداكن وحده، وألوان الأصفر تختلف بين المظهرين. */
const AA_TEXT = 4.5;
const ARTICLE = "/blog/how-much-exercise-per-week-who-guidelines";
const PAGES = [
  "/memberships/one-year",
  "/tools/cost-per-visit",
  "/blog",
  ARTICLE,
  "/location",
  "/programs/personal-training",
  "/account",
];

test.beforeEach(async ({ page, context, baseURL }) => {
  await context.addCookies([{ name: THEME_COOKIE, value: "light", url: baseURL ?? "" }]);
  await page.emulateMedia({ reducedMotion: "reduce" });
});

for (const prefix of ["", "/en"]) {
  for (const path of PAGES) {
    test(`تباين النهاري بلا مخالفات: ${prefix}${path}`, async ({ page }) => {
      await page.goto(`${prefix}${path}`);
      await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
      await expect(page.locator("h1").first()).toBeVisible();
      await page.waitForLoadState("networkidle");
      const { violations } = await new AxeBuilder({ page }).withRules(["color-contrast"]).analyze();
      const nodes = violations.flatMap((violation) => violation.nodes);
      expect(
        nodes.map((node) => `${node.target.join(" ")}: ${node.any[0]?.message ?? "?"}`),
      ).toEqual([]);
    });
  }
}

/** ما يعدّه axe «غير محسوم» في العربية يُقاس من البكسلات المرسومة، والعنصر وسط الشاشة لا تحت الأشرطة. */
async function expectReadable(page: Page, target: Locator): Promise<void> {
  await target.evaluate((node) => {
    node.scrollIntoView({ block: "center", behavior: "instant" });
  });
  expect.soft(await paintedContrast(page, target)).toBeGreaterThanOrEqual(AA_TEXT);
}

test("تباين النهاري مرسومًا بالعربية: الرابط النصي وملخص المقال", async ({ page }) => {
  await page.goto("/programs/personal-training");
  const link = page.locator("main").getByRole("link", { name: "موقع النادي والاتجاهات" });
  await expectReadable(page, link);

  await page.goto(ARTICLE);
  await expectReadable(page, page.locator("#summary-title"));
});
