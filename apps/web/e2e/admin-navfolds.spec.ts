import type { Db } from "@masar/db";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { newClub, newStaff, shell, signIn, TEXT } from "./admin-support";
import { testDb } from "./payments-support";

/**
 * مجموعات التنقل القابلة للطي (قرار المالك 2026-12-25): الطي يخفي روابط المجموعة ويُحفظ للتحميل
 * التالي بلا وميض، والمجموعة المطوية تُبقي القسم الحالي ظاهرًا، والشريط المطوي إلى أيقونات يعرض كل شيء.
 */
const GROUPS = TEXT.nav.groups;
const LAPTOP = { width: 1280, height: 720 };
let db: Db;

test.beforeAll(() => {
  db = testDb();
});

test.afterAll(async () => {
  await db.$disconnect();
});

function sidebar(page: Page): Locator {
  return page.getByRole("navigation", { name: TEXT.nav.label });
}

function group(nav: Locator, label: string): Locator {
  return nav.getByRole("button", { name: label, exact: true });
}

test("الطي يخفي روابط المجموعة، ويُحفظ بعد إعادة التحميل، والبسط يعيدها", async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 0) < 1024, "الشريط الجانبي على الشاشة الواسعة");
  const club = await newClub(db);
  await signIn(page, await newStaff(db, club, { withTotp: true }));
  await page.setViewportSize(LAPTOP);
  await expect(shell(page)).toBeVisible();
  const nav = sidebar(page);
  const all = await nav.getByRole("link").count();
  const blog = nav.getByRole("list", { name: GROUPS.blog });
  const blogLinks = await blog.getByRole("link").count();
  expect(blogLinks).toBeGreaterThan(0);

  await expect(group(nav, GROUPS.blog)).toHaveAttribute("aria-expanded", "true");
  await group(nav, GROUPS.blog).click();
  await expect(group(nav, GROUPS.blog)).toHaveAttribute("aria-expanded", "false");
  await expect(nav.getByRole("link")).toHaveCount(all - blogLinks);

  await page.reload();
  await expect(group(sidebar(page), GROUPS.blog)).toHaveAttribute("aria-expanded", "false");
  await expect(sidebar(page).getByRole("link")).toHaveCount(all - blogLinks);

  await group(sidebar(page), GROUPS.blog).click();
  await expect(sidebar(page).getByRole("link")).toHaveCount(all);
});

test("المجموعة المطوية تُبقي القسم الحالي وحده، والشريط المطوي إلى أيقونات يعرض الكل", async ({
  page,
}) => {
  test.skip((page.viewportSize()?.width ?? 0) < 1024, "الشريط الجانبي على الشاشة الواسعة");
  const club = await newClub(db);
  await signIn(page, await newStaff(db, club, { withTotp: true }));
  await expect(shell(page)).toBeVisible();
  const nav = sidebar(page);
  const all = await nav.getByRole("link").count();
  const general = nav.getByRole("list", { name: GROUPS.general });
  await group(nav, GROUPS.general).click();
  await expect(general.getByRole("link")).toHaveCount(1);
  await expect(general.getByRole("link")).toHaveAttribute("aria-current", "page");

  await group(nav, GROUPS.sales).click();
  await page.getByRole("button", { name: TEXT.shell.collapse }).click();
  await expect(nav.getByRole("link")).toHaveCount(all);
});

test("الدرج على الهاتف يطوي ويبسط بالزر نفسه", async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 0) >= 1024, "الدرج على الهاتف");
  const club = await newClub(db);
  await signIn(page, await newStaff(db, club, { withTotp: true }));
  const opener = page.getByRole("button", { name: TEXT.shell.openMenu });
  const drawer = page.getByRole("dialog", { name: TEXT.nav.label });
  await expect(async () => {
    if (!(await drawer.isVisible())) {
      await opener.click({ timeout: 1000 });
    }
    await expect(drawer).toBeVisible({ timeout: 1000 });
  }).toPass();
  const nav = drawer.getByRole("navigation");
  const all = await nav.getByRole("link").count();
  const sales = await nav.getByRole("list", { name: GROUPS.sales }).getByRole("link").count();
  await group(nav, GROUPS.sales).click();
  await expect(nav.getByRole("link")).toHaveCount(all - sales);
  await group(nav, GROUPS.sales).click();
  await expect(nav.getByRole("link")).toHaveCount(all);
});
