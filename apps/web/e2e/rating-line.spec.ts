import { expect, type Locator, type Page, test } from "@playwright/test";
import { THEME_COOKIE } from "../src/config/theme";
import { paintedContrast } from "./contrast-support";

/**
 * سطر تقييم Google (القرار 165) في واجهة الرئيسية ورأس صفحة الاشتراكات، بالافتراضي الذي أقرّه المالك:
 * النص هو المعنى والنجمة زخرفة، والسطر رابط إلى ملف النادي على Google في لسان جديد، بلا إزاحة ولا تمرير
 * أفقي، وبتباين AA مرسومًا فوق الصورة في المظهرين.
 */
const AA_TEXT = 4.5;
const MAP_URL = "https://maps.app.goo.gl/YBbFEXF2StKmbn137";
const MIN_TARGET = 24;
const LOCALES = [
  { prefix: "", text: "4.5 في جوجل · عدد التقييمات 1,903", hint: "(يفتح في لسان جديد)" },
  { prefix: "/en", text: "4.5 from 1,903 Google reviews", hint: "(opens in a new tab)" },
] as const;
const PAGES = [
  { path: "/", region: "#top" },
  { path: "/memberships", region: "#top" },
] as const;

/** سطر واحد داخل الشاشة بمساحة لمس كافية (WCAG 2.5.8). */
async function expectFits(page: Page, link: Locator, text: Locator): Promise<void> {
  const box = await link.evaluate((node) => {
    const { left, right, height } = node.getBoundingClientRect();
    return { left, right, height };
  });
  const width = await page.evaluate(() => document.documentElement.clientWidth);
  expect(box.left).toBeGreaterThanOrEqual(0);
  expect(box.right).toBeLessThanOrEqual(width);
  expect(box.height).toBeGreaterThanOrEqual(MIN_TARGET);
  const lines = await text.evaluate((node) => node.getClientRects().length);
  expect(lines).toBe(1);
}

async function expectNoOverflow(page: Page): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

for (const theme of ["dark", "light"] as const) {
  for (const { prefix, text, hint } of LOCALES) {
    for (const { path, region } of PAGES) {
      const url = `${prefix}${path}`.replace(/(.)\/$/, "$1");
      test(`سطر التقييم (${theme}): ${url}`, async ({ page, context, baseURL }) => {
        await context.addCookies([{ name: THEME_COOKIE, value: theme, url: baseURL ?? "" }]);
        await page.emulateMedia({ reducedMotion: "reduce" });
        await page.goto(url);
        await expect(page.locator("html")).toHaveAttribute("data-theme", theme);

        const line = page.locator(region).getByTestId("rating-line");
        await expect(page.getByTestId("rating-line")).toHaveCount(1);
        await expect(line).toBeVisible();
        await expect(line).toBeInViewport();
        const link = line.getByRole("link", { name: `${text} ${hint}` });
        await expect(link).toHaveAttribute("href", MAP_URL);
        await expect(link).toHaveAttribute("target", "_blank");
        await expect(link).toHaveAttribute("rel", "noopener");
        await expect(line.locator("svg")).toHaveAttribute("aria-hidden", "true");
        await expect(line.locator("span").first()).toHaveText(text);

        await expectFits(page, link, line.locator("span").first());
        await expectNoOverflow(page);

        expect(await paintedContrast(page, line.locator("span").first())).toBeGreaterThanOrEqual(
          AA_TEXT,
        );
      });
    }
  }
}

test("سطر التقييم لا يزيح التخطيط: موضعه ثابت بعد اكتمال التحميل", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const line = page.getByTestId("rating-line");
  const before = await line.boundingBox();
  await page.waitForLoadState("networkidle");
  expect(await line.boundingBox()).toEqual(before);
});
