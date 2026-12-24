import AxeBuilder from "@axe-core/playwright";
import { expect, type Locator, type Page } from "@playwright/test";
import { setTheme, TEXT } from "./admin-support";

/**
 * عدّة مشتركة لاختبارات «شركاء المتجر» و«السلال المتروكة» وصفحات يلا ستارت في اللوحة: بلاطة رقم
 * باسمها، ومسار مغلق بـ404، وفحص axe في المظهرين.
 */
const WCAG_22_AA = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const THEMES = ["dark", "light"] as const;
const NOT_FOUND = 404;
const STABLE_FRAMES = 3;

/** رقم بلاطة في مجموعة أرقام (`dl` باسمها): القيمة هي أول `dd` بعد التسمية. */
export function statValue(page: Page, group: string, label: string): Locator {
  return page
    .getByLabel(group, { exact: true })
    .locator("> div")
    .filter({ has: page.getByText(label, { exact: true }) })
    .locator("dd")
    .first();
}

/** المسار مغلق على هذا الموظف: 404 وصفحة «غير موجود» في اللوحة. */
export async function expectNotFound(page: Page, path: string): Promise<void> {
  const response = await page.goto(path);
  expect(response?.status(), path).toBe(NOT_FOUND);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(TEXT.notFound.title);
}

/**
 * ينتظر حتى يثبت موضع التمرير عدة إطارات متتالية. التركيز على رسالة الخطأ يمرّر الصفحة إليها بسلاسة،
 * وفحص axe أثناء الحركة يقيس رابط الرجوع وهو يمرّ تحت الشريط العلوي اللاصق، فيختلف الحكم من تشغيل لآخر.
 */
async function scrollSettled(page: Page): Promise<void> {
  const still = (): Promise<boolean> =>
    page.evaluate(
      (frames) =>
        new Promise<boolean>((resolve) => {
          const start = window.scrollY;
          const next = (left: number): void => {
            if (window.scrollY !== start) {
              resolve(false);
            } else if (left === 0) {
              resolve(true);
            } else {
              requestAnimationFrame(() => {
                next(left - 1);
              });
            }
          };
          next(frames);
        }),
      STABLE_FRAMES,
    );
  await expect.poll(still).toBe(true);
}

export async function expectAccessible(page: Page, name: string): Promise<void> {
  await expect(page).toHaveTitle(/\S/);
  await scrollSettled(page);
  const results = await new AxeBuilder({ page }).withTags(WCAG_22_AA).analyze();
  const summary = results.violations.map(
    (violation) =>
      `${violation.id} (${violation.impact ?? "?"}): ${violation.nodes.map((node) => node.target.join(" ")).join(" | ")}`,
  );
  expect(summary, name).toEqual([]);
}

/** يفحص كل مسار في المظهرين؛ `extra` لحالات لا تُفتح برابط (خطأ نموذج مثلًا)، تُفحص في كل مظهر. */
export async function expectPagesAccessible(
  page: Page,
  paths: readonly string[],
  extra?: (theme: string) => Promise<void>,
): Promise<void> {
  for (const theme of THEMES) {
    await setTheme(page, theme);
    for (const path of paths) {
      await page.goto(path);
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await expectAccessible(page, `${theme} ${path}`);
    }
    await extra?.(theme);
  }
}
