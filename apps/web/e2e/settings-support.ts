import { expect, type Browser, type Locator, type Page } from "@playwright/test";
import { TEXT } from "./admin-support";

/** عدّة اختبارات «إعدادات الموقع»: فتح إعداد، وحقوله بمسارها، وحفظه، وإعادته إلى الافتراضي. */
export const SETTINGS = TEXT.settings;
/** مجلد لقطات المراجعة حين يُطلب (`IMPORT_SHOTS_DIR`)؛ السلسلة العادية لا تحفظ لقطات. */
export const SHOTS_DIR = process.env.IMPORT_SHOTS_DIR ?? "";

export async function openSetting(page: Page, id: string): Promise<void> {
  await page.goto(`/admin/content/settings/${id}`);
  await expect(page.getByTestId("setting-section")).toBeVisible();
}

/** حقل بمساره في النموذج (`items.0.visible`، `text.ar`). */
export function field(page: Page, path: string): Locator {
  return page.locator(`#f-${path.replaceAll(".", "-")}`);
}

export async function saveSetting(page: Page): Promise<void> {
  await page.getByRole("button", { name: SETTINGS.form.save }).click();
  await expect(page.getByText(TEXT.notices.content_draft_saved)).toBeVisible();
}

export async function revertSetting(page: Page, id: string): Promise<void> {
  await openSetting(page, id);
  await page.getByRole("button", { name: SETTINGS.form.revert }).click();
  await expect(page.getByText(TEXT.notices.content_setting_reverted)).toBeVisible();
}

export async function publish(page: Page): Promise<void> {
  await page.goto("/admin/content/publish");
  await page.getByRole("button", { name: TEXT.content.publish.submit }).click();
  await expect(page.getByText(TEXT.notices.content_published)).toBeVisible();
}

export async function shot(page: Page, name: string, fullPage = true): Promise<void> {
  if (SHOTS_DIR !== "") {
    await page.screenshot({ path: `${SHOTS_DIR}/${name}.png`, fullPage });
  }
}

/** لا تمرير أفقي في الصفحة. */
export async function expectNoOverflow(page: Page, name: string): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow, `تمرير أفقي: ${name}`).toBeLessThanOrEqual(0);
}

/** اليوم بتقويم الرياض مزاحًا بأيام (`YYYY-MM-DD`). */
const DAY_MS = 86_400_000;
/** الرياض UTC+3 بلا توقيت صيفي. */
const RIYADH_OFFSET_MS = 10_800_000;
const DATE_LENGTH = 10;

/** اللحظة مرة واحدة لكل عملية: اختبار يعبر منتصف الليل يحفظ يومًا ويتوقع اليوم نفسه. */
const RUN_AT = Date.now();

export function clubDay(offsetDays: number): string {
  const shifted = new Date(RUN_AT + RIYADH_OFFSET_MS + offsetDays * DAY_MS);
  return shifted.toISOString().slice(0, DATE_LENGTH);
}

const DESKTOP_WIDTH = 1440;
const VISIT_HEIGHT = 900;

/** صفحة عامة بعين زائر بلا جلسة ولا كوكي معاينة. */
export async function visit(
  browser: Browser,
  origin: string,
  path: string,
  width = DESKTOP_WIDTH,
): Promise<{ page: Page; close: () => Promise<void> }> {
  const context = await browser.newContext({ viewport: { width, height: VISIT_HEIGHT } });
  const page = await context.newPage();
  await page.goto(new URL(path, origin).toString());
  return { page, close: () => context.close() };
}

/** أرقام واتساب في روابط الصفحة، بلا تكرار. */
export async function whatsappNumbers(page: Page): Promise<string[]> {
  const hrefs = await page
    .locator('a[href^="https://wa.me/"]')
    .evaluateAll((links) => links.map((link) => link.getAttribute("href") ?? ""));
  return [...new Set(hrefs.map((href) => new URL(href).pathname.slice(1)))];
}
