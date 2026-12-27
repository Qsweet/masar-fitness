import type { Db } from "@masar/db";
import { createDigitalProgram, insertRawOrder } from "@masar/db/test-support";
import { expect, test, type Locator } from "@playwright/test";
import { newClub, newStaff, shell, signIn } from "./admin-support";
import { testDb } from "./payments-support";

/**
 * ترتيب النظرة العامة (قرار المالك 2026-12-25): لنادٍ له طلبات، مؤشرات الفترة أول الصفحة قبل قائمة
 * الإطلاق؛ وبلا طلبات القائمة أولًا كما في ADMIN_REDESIGN §5.1. و«آخر الطلبات» على الهاتف صف مضغوط.
 */
const ORDERS = 3;
const HOUR_MS = 3_600_000;
/** سطران مضغوطان بحشوهما؛ البطاقة بتسميات كانت ستة أسطر (نحو 225 بكسل). */
const COMPACT_ROW_MAX = 96;
let db: Db;

test.beforeAll(() => {
  db = testDb();
});

test.afterAll(async () => {
  await db.$disconnect();
});

async function top(locator: Locator): Promise<number> {
  return locator.evaluate((node) => node.getBoundingClientRect().top + window.scrollY);
}

async function seedOrders(clubId: string): Promise<void> {
  const product = await createDigitalProgram(db, clubId, { priceMinor: 69_900 });
  for (let index = 0; index < ORDERS; index += 1) {
    const createdAt = new Date(Date.now() - (index + 1) * HOUR_MS);
    await insertRawOrder(db, {
      clubId,
      lines: [{ product }],
      phone: `+96650000200${String(index)}`,
      createdAt,
      expiresAt: new Date(createdAt.getTime() + HOUR_MS),
    });
  }
}

test("بلا طلبات قائمة الإطلاق قبل المؤشرات، ومع الطلبات المؤشرات أولًا", async ({ page }) => {
  const club = await newClub(db);
  await signIn(page, await newStaff(db, club, { withTotp: true }));
  await expect(shell(page)).toBeVisible();
  const launch = page.getByTestId("launch-checklist");
  const revenue = page.getByTestId("kpi-revenue");
  await expect(launch).toBeVisible();
  expect(await top(launch)).toBeLessThan(await top(revenue));

  await seedOrders(club.id);
  await page.reload();
  await expect(page.getByTestId("recent-orders")).toBeVisible();
  // القائمة تصل في البث بعد غيرها: قياسها قبل ظهورها يعيد صفرًا
  await expect(launch).toBeVisible();
  await expect(revenue).toBeVisible();
  expect(await top(revenue)).toBeLessThan(await top(launch));
  expect(await top(page.getByTestId("recent-orders"))).toBeLessThan(await top(launch));
});

test("«آخر الطلبات» على الهاتف صف مضغوط بلا تسميات ولا تمرير أفقي", async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 0) >= 1024, "الصف المضغوط في الحاوية الضيقة");
  const club = await newClub(db);
  await seedOrders(club.id);
  await signIn(page, await newStaff(db, club, { withTotp: true }));
  const rows = page.getByTestId("recent-orders").locator("tbody tr");
  await expect(rows).toHaveCount(ORDERS);
  const box = await rows.first().evaluate((row) => {
    const rect = row.getBoundingClientRect();
    const shown = [...row.querySelectorAll("td")].filter((cell) => cell.offsetParent !== null);
    return { height: rect.height, shown: shown.length, cells: row.querySelectorAll("td").length };
  });
  expect(box.height).toBeLessThanOrEqual(COMPACT_ROW_MAX);
  expect(box.shown).toBe(box.cells - 1);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});
