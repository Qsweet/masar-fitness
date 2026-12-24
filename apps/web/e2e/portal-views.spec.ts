import { expect, type Page } from "@playwright/test";
import { THEME_COOKIE, type ThemeMode } from "../src/config/theme";
import { healthGateText } from "../src/i18n/dictionaries/health-screening-ar";
import { online as t } from "../src/i18n/dictionaries/online-ar";
import { freezeText } from "../src/i18n/dictionaries/online-freeze-ar";
import { MAN, WOMAN } from "../src/test/health-screening-fixtures";
import { axeViolations, horizontalOverflow, main, test, watchPage } from "./portal-checks";
import { signedInMember } from "./portal-support";

/** كل شاشة في البوابة تعمل: عنوان واحد، بلا خطأ console ولا طلب خارجي ولا تمرير أفقي، وaxe في المظهرين. */
const THEMES: readonly ThemeMode[] = ["dark", "light"];
const SCREENS = ["today", "plan", "workout", "scan", "week", "account", "survey/review"];
declare global {
  interface Window {
    __portalCls?: number;
  }
}

/** كبوابة الجودة العامة (`quality-sweep.spec.ts`): لا انزياح، والهامش للأعداد العائمة. */
const CLS_BUDGET = 0.001;
const SETTLE_MS = 500;

/**
 * عيبان قائمان في الواجهة، لكل منهما اختبار `test.fail` أسفل الملف: يمر ما بقي العيب ويفشل متى أُصلح،
 * فيُحذف حينها هو واستثناؤه. كل فحص آخر على الشاشتين كامل.
 */
const STAGES_SCROLL_UP_TO = 760;
const STAGES_NOT_FOCUSABLE = "scrollable-region-focusable (serious): ol";

function h1(page: Page) {
  return page.getByRole("heading", { level: 1 });
}

function widthOf(page: Page): number {
  return page.viewportSize()?.width ?? 0;
}

async function useTheme(page: Page, origin: string, theme: ThemeMode): Promise<void> {
  await page.context().addCookies([{ name: THEME_COOKIE, value: theme, url: origin }]);
}

async function expectHealthy(
  page: Page,
  screen: string,
  problems: readonly string[],
): Promise<void> {
  await page.waitForLoadState("networkidle");
  const width = widthOf(page);
  if (screen !== "today") await expect.soft(h1(page)).toHaveCount(1);
  const known = screen === "survey/review" && width <= STAGES_SCROLL_UP_TO;
  const violations = await axeViolations(page);
  expect
    .soft(violations.filter((violation) => !known || violation !== STAGES_NOT_FOCUSABLE))
    .toEqual([]);
  expect.soft(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  expect.soft(problems).toEqual([]);
}

for (const theme of THEMES) {
  for (const screen of SCREENS) {
    test(`الشاشة سليمة: ${screen} (${theme})`, async ({ page, db, origin }) => {
      const problems = watchPage(page);
      await page.emulateMedia({ reducedMotion: "reduce" });
      await signedInMember(page, db, origin, { profile: MAN, weightKg: 80 });
      await useTheme(page, origin, theme);
      expect((await page.goto(`/online/${screen}`))?.status()).toBe(200);
      await expect(page).toHaveURL(`${origin}/online/${screen}`);
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await expectHealthy(page, screen, problems);
    });
  }

  test(`هوية النساء وبطاقة السلامة سليمتان (${theme})`, async ({ page, db, origin }) => {
    const problems = watchPage(page);
    await page.emulateMedia({ reducedMotion: "reduce" });
    const profile = { ...WOMAN, pregnancy: "undisclosed" };
    await signedInMember(page, db, origin, { profile, weightKg: 60 });
    await useTheme(page, origin, theme);
    for (const screen of ["today", "plan"]) {
      await page.goto(`/online/${screen}`);
      await expect(main(page).getByText(healthGateText.title)).toBeVisible();
      await expectHealthy(page, screen, problems);
    }
  });
}

test("لا انزياح في «اليوم» أثناء التحميل", async ({ page, db, origin }) => {
  await signedInMember(page, db, origin, { profile: MAN, weightKg: 80 });
  await page.addInitScript(() => {
    window.__portalCls = 0;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        const shift = entry as PerformanceEntry & { value: number; hadRecentInput: boolean };
        if (!shift.hadRecentInput) window.__portalCls = (window.__portalCls ?? 0) + shift.value;
      }
    }).observe({ type: "layout-shift", buffered: true });
  });
  await page.goto("/online/today", { waitUntil: "networkidle" });
  await page.waitForTimeout(SETTLE_MS);
  expect(await page.evaluate(() => window.__portalCls)).toBeLessThanOrEqual(CLS_BUDGET);
});

test("التمرين: يبدأ ثم يُسجَّل إنجازه في «اليوم» و«تقاريري»", async ({ page, db, origin }) => {
  const problems = watchPage(page);
  await signedInMember(page, db, origin, { profile: MAN });
  await page.goto("/online/workout");
  await page.getByRole("button", { name: "ابدأ تمرين اليوم الآن" }).click();
  const finish = page.getByRole("button", { name: t.finish });
  await expect(finish).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  expect.soft(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  await finish.click();
  await expect(page).toHaveURL(/\/online\/today\?notice=saved$/);
  await page.goto("/online/week");
  await expect(main(page).getByText("مكتملة ✓")).toHaveCount(1);
  expect(problems).toEqual([]);
});

test("التجميد يوقف البرنامج ويبقي الحساب، والاستئناف يفتحه", async ({ page, db, origin }) => {
  await signedInMember(page, db, origin, { profile: MAN, weightKg: 80 });
  await page.goto("/online/account");
  await page.getByLabel(freezeText.confirm).check();
  await page.getByRole("button", { name: freezeText.submit }).click();
  await expect(main(page).getByText(freezeText.activeTitle)).toBeVisible();
  for (const screen of ["today", "plan"]) {
    await page.goto(`/online/${screen}`);
    await expect(page).toHaveURL(/\/online\/account\?notice=frozen$/);
    await expect(page.getByText(freezeText.noticeFrozen)).toBeVisible();
  }
  await page.getByRole("button", { name: freezeText.resume }).click();
  await expect(page.getByText(freezeText.noticeResumed)).toBeVisible();
  await page.goto("/online/today");
  await expect(page).toHaveURL(`${origin}/online/today`);
});

test("«اليوم» لها عنوان رئيسي واحد", async ({ page, db, origin }) => {
  test.fail(true, "h1 في بطاقة الترحيب، وهي مخفية حتى 64rem ومن 84rem فما فوق (المقاسان هنا)");
  await signedInMember(page, db, origin, { profile: MAN });
  await page.goto("/online/today");
  await expect(main(page)).toBeVisible();
  expect(await h1(page).count()).toBe(1);
});

test("مراحل الاستبيان تُمرَّر بلوحة المفاتيح", async ({ page, db, origin }) => {
  test.fail(widthOf(page) <= STAGES_SCROLL_UP_TO, "قائمة المراحل تُمرَّر أفقيًا ولا تأخذ التركيز");
  await signedInMember(page, db, origin, { profile: MAN });
  await page.goto("/online/survey/review");
  await expect(h1(page)).toBeVisible();
  expect(await axeViolations(page)).not.toContain(STAGES_NOT_FOCUSABLE);
});
