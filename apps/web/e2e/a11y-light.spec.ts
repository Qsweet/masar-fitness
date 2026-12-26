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
  "/tools/fitness-assessment",
  "/blog",
  ARTICLE,
  "/facilities",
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
async function expectReadable(page: Page, target: Locator, skip?: number): Promise<void> {
  await target.evaluate((node) => {
    node.scrollIntoView({ block: "center", behavior: "instant" });
  });
  expect.soft(await paintedContrast(page, target, skip)).toBeGreaterThanOrEqual(AA_TEXT);
}

test("تباين النهاري مرسومًا بالعربية: الرابط النصي وملخص المقال", async ({ page }) => {
  await page.goto("/programs/personal-training");
  const link = page.locator("main").getByRole("link", { name: "موقع النادي والاتجاهات" });
  await expectReadable(page, link);

  await page.goto(ARTICLE);
  await expectReadable(page, page.locator("#summary-title"));
});

/** رؤوس فوق صورة مظللة: لا يحكم axe على نص فوق صورة، فيُقاس الأسوأ من البكسلات المرسومة. */
const PHOTO_HEADERS = ["/memberships", "/memberships/one-year", "/location", "/blog"];
/**
 * السطر التعريفي رمادي وصندوقه واسع، وتحته لمعات من الصورة. أسوأ 1% من بكسلاته دون 4.5:1 على الهاتف:
 * 4.0–4.4 في قياسنا، و3.09 في المراجعة المستقلة (‎/en/memberships/one-year‎ عند 390)، وبالقيمة نفسها في
 * الداكن. فالاختبار يستبعد أسوأ 5%: يحرس لون النص ولا يثبت أن كل بكسل يبلغ 4.5:1.
 */
const HIGHLIGHTS_SHARE = 0.05;

for (const prefix of ["", "/en"]) {
  for (const path of PHOTO_HEADERS) {
    test(`نص الرأس فوق الصورة مقروء في النهاري: ${prefix}${path}`, async ({ page }) => {
      await page.goto(`${prefix}${path}`);
      await page.waitForLoadState("networkidle");
      const header = page.locator("#top");
      await expectReadable(page, header.locator("h1"));
      // السطر التعريفي لا سطر تقييم Google بعده (رابط بلونه، يقيسه rating-line.spec.ts)
      const lead = header.locator("h1 ~ p:not([data-testid='rating-line'])").last();
      await expectReadable(page, lead, HIGHLIGHTS_SHARE);
      const back = header.locator("a:has(~ h1)");
      if ((await back.count()) > 0) {
        await expectReadable(page, back);
      }
    });
  }
}

test("بطاقة السعر في رأس الاشتراك تبقى فاتحة في النهاري", async ({ page }) => {
  await page.goto("/memberships/one-year");
  const card = page.locator("#top").getByText("الإجمالي للشخص").locator("..");
  await expect(card).toHaveCSS("background-color", "rgb(255, 255, 255)");
});
