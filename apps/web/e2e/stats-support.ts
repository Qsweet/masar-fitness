import AxeBuilder from "@axe-core/playwright";
import { expect, type Browser } from "@playwright/test";
import { shot } from "./settings-support";

/**
 * شريط الأرقام والإعدادات مُدخلة ومنشورة (القراران 101 و113): خانة لكل قيمة أُدخلت، ووسم المصدر وسطر
 * التاريخ والنجوم مع التقييم، والقيم النهائية في HTML بلا JavaScript، والعدّ التصاعدي عند دخول الشريط،
 * والتمركز بلا تمرير أفقي بخمسة عروض، وaxe. يُستدعى من `site-settings.spec.ts` بعد النشر على نادي الموقع.
 */
export interface StatsExpectation {
  /** معرّفات الخانات بترتيبها */
  readonly ids: readonly string[];
  /** التقييم كما أُدخل، وعدد المراجعات منسّقًا */
  readonly rating: string;
  readonly reviews: string;
  readonly reviewsTarget: string;
}

const PHONE = 390;
const LAPTOP = 1366;
const DESKTOP = 1440;
const SCALED_DESKTOP = 1536;
const WIDE = 1920;
const WIDTHS = [PHONE, LAPTOP, DESKTOP, SCALED_DESKTOP, WIDE];
const HEIGHT = 900;
const TOLERANCE_PX = 1;
const WCAG_22_AA = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

async function expectServerHtml(browser: Browser, origin: string, expected: StatsExpectation) {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto(`${origin}/`);
  const strip = page.locator("#stats");
  expect(
    await strip
      .locator("[data-stat]")
      .evaluateAll((tiles) => tiles.map((tile) => tile.dataset.stat)),
  ).toEqual([...expected.ids]);
  await expect(strip.locator("[data-stat='rating'] dd")).toContainText(expected.rating);
  await expect(strip.locator("[data-stat='reviews'] dd")).toContainText(expected.reviews);
  await expect(strip.getByText("Google", { exact: true })).toHaveCount(2);
  await expect(strip.getByRole("img", { name: `${expected.rating} من 5 نجوم` })).toBeVisible();
  await expect(strip.locator("#stats-source")).toContainText("Google");
  // السنة والتقييم ثابتان، وعدد المراجعات وحده يُعدّ
  await expect(strip.locator("[data-countup]")).toHaveCount(1);
  await context.close();
}

async function expectCountUp(browser: Browser, origin: string, expected: StatsExpectation) {
  const context = await browser.newContext({ viewport: { width: DESKTOP, height: HEIGHT } });
  const page = await context.newPage();
  await page.goto(`${origin}/`, { waitUntil: "networkidle" });
  const reviews = page.locator(`#stats [data-countup-to='${expected.reviewsTarget}']`);
  await page.locator("#stats").scrollIntoViewIfNeeded();
  await expect(reviews).toHaveAttribute("data-counting", "");
  await expect(reviews).toHaveAttribute("aria-label", expected.reviews);
  await expect(reviews.locator("[data-countup-live]")).toHaveAttribute("aria-hidden", "true");
  await expect(reviews).not.toHaveAttribute("data-counting", "");
  await expect(reviews).toHaveText(expected.reviews);
  await expect(page.locator("#stats [data-reveal='stagger']")).toHaveAttribute(
    "data-reveal-state",
    "done",
  );
  await context.close();
}

async function expectCentred(browser: Browser, origin: string) {
  const context = await browser.newContext({ reducedMotion: "reduce" });
  const page = await context.newPage();
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: HEIGHT });
    await page.goto(`${origin}/`, { waitUntil: "networkidle" });
    const report = await page.evaluate(() => {
      const root = document.documentElement;
      const tiles = Array.from(document.querySelectorAll("#stats [data-stat]"), (tile) =>
        tile.getBoundingClientRect(),
      );
      const left = Math.min(...tiles.map((tile) => tile.left));
      const right = Math.max(...tiles.map((tile) => tile.right));
      return {
        overflow: root.scrollWidth - root.clientWidth,
        start: left,
        end: root.clientWidth - right,
      };
    });
    expect(report.overflow, `تمرير أفقي عند ${String(width)}`).toBeLessThanOrEqual(0);
    expect(report.start, `خارج الشاشة عند ${String(width)}`).toBeGreaterThanOrEqual(0);
    expect(
      Math.abs(report.start - report.end),
      `غير متمركز عند ${String(width)}`,
    ).toBeLessThanOrEqual(TOLERANCE_PX);
    if (width === PHONE || width === DESKTOP) {
      const results = await new AxeBuilder({ page })
        .include("#stats")
        .withTags(WCAG_22_AA)
        .analyze();
      expect(results.violations.map((violation) => violation.id)).toEqual([]);
      await page.locator("#stats").scrollIntoViewIfNeeded();
      await shot(page, `public-home-stats-set-${String(width)}`, false);
    }
  }
  await context.close();
}

export async function expectStatsStrip(
  browser: Browser,
  origin: string,
  expected: StatsExpectation,
): Promise<void> {
  await expectServerHtml(browser, origin, expected);
  await expectCountUp(browser, origin, expected);
  await expectCentred(browser, origin);
}
