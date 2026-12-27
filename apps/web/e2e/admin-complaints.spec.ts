import type { Db } from "@masar/db";
import { expect, test } from "@playwright/test";
import { COMPLAINT_ADMIN_ROUTES } from "../src/config/admin-complaints";
import { ACCOUNT_PATH, COMPLAINT_ROUTES } from "../src/config/routes";
import { navLinks, newClub, newStaff, signIn, TEXT } from "./admin-support";
import { testDb } from "./payments-support";

/** علم الشكاوى مغلق (الافتراضي) على هذا الخادم: لا صفحة ولا رابط في الموقع ولا في اللوحة (القرار 185). */
let db: Db;

test.beforeAll(() => {
  db = testDb();
});

test.afterAll(async () => {
  await db.$disconnect();
});

test("COMPLAINTS_ENABLED مغلق: لا صفحات ولا روابط", async ({ page }) => {
  for (const path of Object.values(COMPLAINT_ROUTES)) {
    for (const url of [path, `/en${path}`]) {
      expect((await page.goto(url))?.status(), url).toBe(404);
    }
  }
  for (const url of ["/", ACCOUNT_PATH, "/privacy"]) {
    await page.goto(url);
    await expect(page.locator(`a[href*="${COMPLAINT_ROUTES.form}"]`), url).toHaveCount(0);
  }
  await expect(page.getByText(TEXT.complaints.title)).toHaveCount(0);

  await signIn(page, await newStaff(db, await newClub(db), { withTotp: true }));
  expect(await navLinks(page)).not.toContain(TEXT.nav.complaints);
  for (const path of Object.values(COMPLAINT_ADMIN_ROUTES)) {
    expect((await page.goto(path))?.status(), path).toBe(404);
  }
});
