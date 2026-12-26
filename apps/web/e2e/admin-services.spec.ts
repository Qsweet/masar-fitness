import type { Db } from "@masar/db";
import { expect, test } from "@playwright/test";
import { SERVICE_ROUTES } from "../src/config/admin-services";
import { navLinks, newClub, newStaff, signIn, TEXT } from "./admin-support";
import { testDb } from "./payments-support";

/** علم الخدمات مغلق (الافتراضي) على هذا الخادم: لا مدخل في القائمة ولا صفحة تُفتح، ولو لمالك (القرار 179). */
let db: Db;

test.beforeAll(() => {
  db = testDb();
});

test.afterAll(async () => {
  await db.$disconnect();
});

test("SERVICES_ENABLED مغلق: لا قائمة ولا صفحات", async ({ page }) => {
  await signIn(page, await newStaff(db, await newClub(db), { withTotp: true }));
  const links = await navLinks(page);
  for (const label of Object.values(TEXT.services.nav)) {
    expect(links).not.toContain(label);
  }
  for (const path of Object.values(SERVICE_ROUTES)) {
    expect((await page.goto(path))?.status(), path).toBe(404);
  }
});
