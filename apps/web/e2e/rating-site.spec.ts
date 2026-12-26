import { oldestClubId, type Db } from "@masar/db";
import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import { THEME_COOKIE } from "../src/config/theme";
import { newStaff, signIn } from "./admin-support";
import { paintedContrast } from "./contrast-support";
import { testDb } from "./payments-support";
import { field, openSetting, publish, revertSetting, saveSetting } from "./settings-support";

/**
 * سطر تقييم Google (القرار 165) على نادي الموقع العام: لا يظهر حتى يدخل المالك الرقمين ويفعّله وينشر،
 * ثم يظهر برقمَي الإعداد المنشور في واجهة الرئيسية ورأس صفحة الاشتراكات باللغتين والمظهرين والمقاسين،
 * رابطًا إلى ملف النادي على Google بتباين AA وبلا تمرير أفقي، ويغيب بإطفائه ونشره. مشروع أخير بعد كل
 * ما يقرأ الموقع، ويعيد الإعداد إلى افتراضيه في آخره.
 */
const AA_TEXT = 4.5;
const MAP_URL = "https://maps.app.goo.gl/YBbFEXF2StKmbn137";
const MIN_TARGET = 24;
const HEIGHT = 900;
const WIDTHS = [390, 1440] as const;
const LOCALES = [
  { prefix: "", text: "4.6 في جوجل · عدد التقييمات 1,900", hint: "(يفتح في لسان جديد)" },
  { prefix: "/en", text: "4.6 from 1,900 Google reviews", hint: "(opens in a new tab)" },
] as const;
const PAGES = ["/", "/memberships"] as const;
let db: Db;

test.describe.configure({ mode: "serial" });

test.beforeAll(() => {
  db = testDb();
});

test.afterAll(async () => {
  await db.$disconnect();
});

async function signInManager(page: Page): Promise<string> {
  const clubId = await oldestClubId(db);
  expect(clubId).not.toBeNull();
  await signIn(page, await newStaff(db, { id: clubId ?? "" }, { role: "manager", withTotp: true }));
  return new URL(page.url()).origin;
}

/** صفحة عامة بعين زائر بلا جلسة، بمظهر ومقاس. */
async function visitor(
  browser: Browser,
  origin: string,
  width: number,
  theme: "dark" | "light",
): Promise<Page> {
  const context = await browser.newContext({
    viewport: { width, height: HEIGHT },
    reducedMotion: "reduce",
  });
  await context.addCookies([{ name: THEME_COOKIE, value: theme, url: origin }]);
  return context.newPage();
}

/** سطر واحد داخل الشاشة بمساحة لمس كافية (WCAG 2.5.8)، بلا تمرير أفقي. */
async function expectFits(page: Page, link: Locator, text: Locator): Promise<void> {
  const box = await link.evaluate((node) => {
    const { left, right, height } = node.getBoundingClientRect();
    return { left, right, height };
  });
  const width = await page.evaluate(() => document.documentElement.clientWidth);
  expect(box.left).toBeGreaterThanOrEqual(0);
  expect(box.right).toBeLessThanOrEqual(width);
  expect(box.height).toBeGreaterThanOrEqual(MIN_TARGET);
  expect(await text.evaluate((node) => node.getClientRects().length)).toBe(1);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

async function expectLine(page: Page, text: string, hint: string): Promise<void> {
  await expect(page.getByTestId("rating-line")).toHaveCount(1);
  const line = page.locator("#top").getByTestId("rating-line");
  await expect(line).toBeVisible();
  const link = line.getByRole("link", { name: `${text} ${hint}` });
  await expect(link).toHaveAttribute("href", MAP_URL);
  await expect(link).toHaveAttribute("target", "_blank");
  await expect(link).toHaveAttribute("rel", "noopener");
  await expect(line.locator("svg")).toHaveAttribute("aria-hidden", "true");
  const words = line.locator("span").first();
  await expect(words).toHaveText(text);
  await expectFits(page, link, words);
  expect(await paintedContrast(page, words)).toBeGreaterThanOrEqual(AA_TEXT);
}

async function expectHidden(browser: Browser, origin: string): Promise<void> {
  const page = await visitor(browser, origin, WIDTHS[1], "dark");
  for (const path of ["/", "/memberships", "/en", "/en/memberships"]) {
    await page.goto(new URL(path, origin).toString());
    await expect(page.locator("h1")).toBeVisible();
    await expect(page.getByTestId("rating-line"), path).toHaveCount(0);
    await expect(page.locator("#top p:empty"), path).toHaveCount(0);
  }
  await page.context().close();
}

test("المسودة لا تُظهر السطر، وبعد النشر يظهر برقمَي الإعداد في الصفحتين باللغتين والمظهرين والمقاسين", async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000);
  const origin = await signInManager(page);
  await expectHidden(browser, origin);

  await openSetting(page, "club.rating");
  await field(page, "showLine").check();
  await field(page, "value").fill("4.6");
  await field(page, "count").fill("1900");
  await saveSetting(page);
  // محفوظ في المسودة ولم يُنشر: الزائر لا يرى شيئًا
  await expectHidden(browser, origin);

  await publish(page);
  for (const width of WIDTHS) {
    for (const theme of ["dark", "light"] as const) {
      const site = await visitor(browser, origin, width, theme);
      for (const { prefix, text, hint } of LOCALES) {
        for (const path of PAGES) {
          await site.goto(new URL(`${prefix}${path}`.replace(/(.)\/$/, "$1"), origin).toString());
          await expect(site.locator("html")).toHaveAttribute("data-theme", theme);
          await expectLine(site, text, hint);
        }
      }
      await site.context().close();
    }
  }
  const home = await visitor(browser, origin, WIDTHS[1], "dark");
  await home.goto(origin);
  const jsonLd = await home.locator('script[type="application/ld+json"]').allTextContents();
  expect(jsonLd.join("\n")).not.toMatch(/aggregateRating|ratingValue|reviewCount/i);
  await home.context().close();
  const llms = await (await page.request.get("/llms.txt")).text();
  expect(llms).toContain(`- [4.6 في جوجل · عدد التقييمات 1,900](${MAP_URL})`);
  expect(llms).toContain(`- [4.6 from 1,900 Google reviews](${MAP_URL})`);
});

test("إطفاء السطر ونشره يزيله بلا غلاف فارغ، والعودة إلى الافتراضي تبقيه غائبًا", async ({
  page,
  browser,
}) => {
  test.setTimeout(180_000);
  const origin = await signInManager(page);
  await openSetting(page, "club.rating");
  await field(page, "showLine").uncheck();
  await saveSetting(page);
  await publish(page);
  await expectHidden(browser, origin);

  await revertSetting(page, "club.rating");
  await publish(page);
  await expectHidden(browser, origin);
  expect(await (await page.request.get("/llms.txt")).text()).not.toContain("جوجل");
});
