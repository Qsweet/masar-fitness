import type { Db } from "@masar/db";
import { createPlan } from "@masar/db/test-support";
import { expect, test } from "@playwright/test";
import { field } from "./admin-catalog-support";
import { newClub, newStaff, signIn, TEXT } from "./admin-support";
import { testDb } from "./payments-support";

/** شروط التقسيط للمالك (القرار 220): القيم المحفوظة، والمراجعة قبل الكتابة، والحفظ. */
const INSTALLMENTS = TEXT.sales.installments;
const PATH = "/admin/sales/installments/settings";

let db: Db;

test.beforeAll(() => {
  db = testDb();
});

test.afterAll(async () => {
  await db.$disconnect();
});

test("المالك يعدّل شروط التقسيط بمراجعة ثم تأكيد", async ({ page }, info) => {
  const club = await newClub(db);
  await createPlan(db, club.id, { priceMinor: 99_900, durationMonths: 6 });
  await createPlan(db, club.id, { priceMinor: 149_900, durationMonths: 12 });
  await createPlan(db, club.id, { priceMinor: 69_900, durationMonths: 3 });
  await signIn(page, await newStaff(db, club, { withTotp: true }));
  await page.goto(PATH);
  await expect(page.getByText(INSTALLMENTS.open.isClosed)).toBeVisible();
  // ناقص الشروط والقناة: لا زر فتح
  await expect(page.getByRole("button", { name: INSTALLMENTS.open.submitOpen })).toHaveCount(0);
  const rows = page.getByTestId("installments-preview").locator("dt + dd");
  await expect(rows).toHaveCount(4);
  await expect(rows.nth(1)).toContainText("350");
  await expect(rows.nth(3)).toContainText("بعد 90 يومًا");
  const first = field(page, INSTALLMENTS.fields.firstPayment.label);
  await expect(first).toHaveValue("299");
  if (process.env.IMPORT_SHOTS_DIR !== undefined) {
    const path = `${process.env.IMPORT_SHOTS_DIR}/installments-settings-${info.project.name}.png`;
    await page.screenshot({ path, fullPage: true });
  }
  await first.fill("350");
  await page.getByRole("button", { name: INSTALLMENTS.review, exact: true }).click();
  await expect(page.getByTestId("form-review")).toContainText("من 299 إلى 350");
  expect(await db.installmentSettings.count({ where: { clubId: club.id } })).toBe(0);
  await page.getByRole("button", { name: INSTALLMENTS.confirm.submit }).click();
  await expect(page.getByText(TEXT.notices.installment_settings_updated)).toBeVisible();
  await expect(first).toHaveValue("350");
});

test("التقسيط للمالك وحده: المدير والمبيعات والمحرر يرون 404", async ({ page }) => {
  const club = await newClub(db);
  for (const role of ["manager", "sales", "editor"] as const) {
    await page.context().clearCookies();
    await signIn(page, await newStaff(db, club, { role, withTotp: true }));
    expect((await page.goto(PATH))?.status(), role).toBe(404);
  }
});
