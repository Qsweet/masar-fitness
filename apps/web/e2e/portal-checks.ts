import AxeBuilder from "@axe-core/playwright";
import type { Db } from "@masar/db";
import type { NutritionTargets } from "@masar/domain";
import { test as base, expect, type Locator, type Page } from "@playwright/test";
import { weightNote } from "../src/features/online/member-nutrition";
import { nutritionText } from "../src/i18n/dictionaries/nutrition-ar";
import { testDb } from "./payments-support";
import { riyadhToday } from "./portal-support";

interface PortalFixtures {
  /** أصل البوابة (`baseURL` المشروع). */
  readonly origin: string;
  readonly db: Db;
}

/** أصل البوابة، وقاعدة الاختبار نفسها التي يعمل عليها الخادم. */
export const test = base.extend<PortalFixtures>({
  origin: ({ baseURL }, provide) => provide(baseURL ?? ""),
  db: async ({ origin }, provide) => {
    if (origin === "") throw new Error("هذه المواصفات تعمل في مشروعي portal وحدهما");
    const db = testDb();
    await provide(db);
    await db.$disconnect();
  },
});

export const NUTRITION_SCREENS = ["today", "plan"] as const;
export type NutritionScreen = (typeof NUTRITION_SCREENS)[number];

const WCAG_22_AA = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

/** أي رقم هدف غذائي ظاهر. عدّاد ما سجّله المشترك («0 كوب» و«أكواب الماء») ليس هدفًا. */
const TARGET_NUMBERS = [
  /kcal/iu,
  /\d\s*جم/u,
  /\/\s*\d+\s*كوب/u,
  /\d\s*أكواب(?!\s*الماء)/u,
  /\d\s*لتر/u,
];

export function main(page: Page): Locator {
  return page.locator("#main-content");
}

function card(page: Page, label: string): Locator {
  return main(page).getByText(label, { exact: true }).locator("..");
}

async function expectSource(row: Locator, source: NutritionTargets["proteinSource"]) {
  await expect(row.getByText(nutritionText.staffNote)).toHaveCount(source === "staff" ? 1 : 0);
}

/** الأرقام الظاهرة هي ناتج المجال نفسه، ومصدر كل رقم كما هو. «اليوم» لا تعرض السعرات. */
export async function expectTargets(
  page: Page,
  screen: NutritionScreen,
  targets: NutritionTargets,
) {
  const { calories, proteinGrams, proteinSource, waterCups, waterLiters, waterSource } = targets;
  const [protein, water] = [card(page, nutritionText.protein), card(page, nutritionText.water)];
  const isToday = screen === "today";
  await expect(protein.locator("strong")).toHaveText(
    isToday ? `0 / ${String(proteinGrams)} جم` : `${String(proteinGrams)} جم`,
  );
  await expect(water.locator("strong")).toHaveText(
    isToday ? `0 / ${String(waterCups)} كوب` : `${String(waterCups)} أكواب`,
  );
  await expect(protein.locator("strong")).toBeVisible();
  await expect(water.locator("strong")).toBeVisible();
  await expectSource(protein, proteinSource);
  await expectSource(water, waterSource);
  if (isToday) return;
  await expect(card(page, nutritionText.calories).locator("strong")).toHaveText(
    `${calories.toLocaleString("en-US")} kcal`,
  );
  await expect(main(page).getByText(weightNote(riyadhToday()))).toBeVisible();
  if (waterSource === "formula") {
    await expect(water).toContainText(nutritionText.waterNote.replace("{liters}", waterLiters));
  }
}

/** لا رقم هدف في النص الظاهر، ولا في HTML المرسل (ومنه حمولة React التي لا تُرى). */
export async function expectNoTargets(page: Page): Promise<void> {
  const text = await main(page).innerText();
  for (const pattern of TARGET_NUMBERS) expect(text).not.toMatch(pattern);
  for (const label of [nutritionText.calories, nutritionText.protein, nutritionText.water]) {
    await expect(main(page).getByText(label, { exact: true })).toHaveCount(0);
  }
  const html = await page.content();
  expect(html).not.toContain("kcal");
  // «152 جم» في حمولة React قطعتان بينهما علامات ترقيم؛ «كجم» للوزن لا تطابق
  expect(html).not.toMatch(/\d[^\p{L}\d]{1,12}جم/u);
  expect(html).not.toContain(nutritionText.staffNote);
  expect(html).not.toMatch(/"?(?:proteinGoal|waterGoal|targetOverride|calories)\\?"?:/u);
}

/** أخطاء console والصفحة (ومنها مخالفات CSP)، وكل طلب خرج عن الجهاز. */
export function watchPage(page: Page): string[] {
  const problems: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") problems.push(message.text());
  });
  page.on("pageerror", (error) => problems.push(error.message));
  page.on("request", (request) => {
    const { protocol, hostname } = new URL(request.url());
    const isLocal = hostname === "127.0.0.1" || hostname.endsWith("localhost");
    if (protocol.startsWith("http") && !isLocal) problems.push(`external: ${hostname}`);
  });
  return problems;
}

export async function axeViolations(page: Page): Promise<string[]> {
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG_22_AA).analyze();
  return violations.map(
    ({ id, impact, nodes }) =>
      `${id} (${impact ?? "?"}): ${nodes.map((node) => node.target.join(" ")).join(" | ")}`,
  );
}

export function horizontalOverflow(page: Page): Promise<number> {
  return page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
}
