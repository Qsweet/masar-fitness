import type { Db } from "@masar/db";
import { expect, test } from "@playwright/test";
import { newClub, newStaff, signIn, TEXT } from "./admin-support";
import { testDb } from "./payments-support";

/** البيانات الصحية في اللوحة (القرار 159): من يفتحها، وسطر واحد لكل فتح حقيقي في المتصفح. */
const PAGES = [
  ["/admin/online/cases", "health_cases_viewed"],
  ["/admin/online/scans", "health_scans_viewed"],
] as const;
const ENTRIES = PAGES.map(([path]) => `main a[href="${path}"]`).join(", ");
/** مداخل الصفحتين في لوحة يلا ستارت: قسم لكل صفحة، وبلاطة «استفسارات مفتوحة» رابط ثانٍ إلى الاستفسارات. */
const ENTRY_LINKS = PAGES.length + 1;
let db: Db;

test.beforeAll(() => {
  db = testDb();
});

test.afterAll(async () => {
  await db.$disconnect();
});

test("المدير يفتح الصفحتين بسطر واحد لكل فتح، ولا سطر من عرض روابطهما", async ({ page }) => {
  const club = await newClub(db);
  const manager = await newStaff(db, club, { role: "manager", withTotp: true });
  const reads = async () => {
    const rows = await db.auditLog.findMany({
      where: { clubId: club.id, action: { startsWith: "health_" } },
      orderBy: { createdAt: "asc" },
    });
    return rows.map(({ action, actor }) => [action, actor]);
  };
  await signIn(page, manager);
  await page.goto("/admin");
  await page.goto("/admin/online");
  await expect(page.locator(ENTRIES)).toHaveCount(ENTRY_LINKS);
  await page.locator(ENTRIES).last().hover();
  await page.waitForLoadState("networkidle");
  expect(await reads()).toEqual([]);
  const expected: string[][] = [];
  for (const [path, action] of PAGES) {
    const response = await page.goto(path);
    expect(response?.status()).toBe(200);
    expected.push([action, `staff:${manager.id}`]);
    expect(await reads()).toEqual(expected);
  }
});

test("المبيعات: 404 على الصفحتين، ولا مدخل لهما في لوحة يلا ستارت", async ({ page }) => {
  const club = await newClub(db);
  await signIn(page, await newStaff(db, club, { role: "sales", withTotp: true }));
  await page.goto("/admin/online");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.locator(ENTRIES)).toHaveCount(0);
  for (const [path] of PAGES) {
    const response = await page.goto(path);
    expect(response?.status(), path).toBe(404);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(TEXT.notFound.title);
  }
  expect(
    await db.auditLog.count({ where: { clubId: club.id, action: { startsWith: "health_" } } }),
  ).toBe(0);
});
