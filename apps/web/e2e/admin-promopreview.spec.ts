import type { Db } from "@masar/db";
import { expect, test } from "@playwright/test";
import { field, PROMOTIONS, seedProduct } from "./admin-catalog-support";
import { newClub, newStaff, signIn } from "./admin-support";
import { testDb } from "./payments-support";

/** معاينة «ماذا سيدفع العميل» في نموذج العرض، على 390 و1440. */
const form = PROMOTIONS.form;
const PLAN = { nameAr: "3 أشهر", nameEn: "3 months", price: "649", bonusMonths: "0" };

let db: Db;

test.beforeAll(() => {
  db = testDb();
});

test.afterAll(async () => {
  await db.$disconnect();
});

test("معاينة ما سيدفعه العميل قبل الحفظ: تتبدّل مع النوع والقيمة، ولا تحفظ شيئًا", async ({
  page,
}) => {
  const club = await newClub(db);
  const owner = await newStaff(db, club, { withTotp: true });
  await seedProduct({ db, club, staff: owner }, PLAN);
  await signIn(page, owner);
  await page.goto("/admin/sales/promotions/new");
  const preview = page.getByTestId("promotion-preview");
  await expect(preview).toContainText(form.preview.needsValue);
  await field(page, form.discountKind).selectOption("fixed_amount");
  await expect(page.getByText(form.amountTip)).toBeVisible();
  await field(page, form.amount).fill("399");
  await expect(preview).toContainText("العميل سيدفع 250\u00a0⃁ بدل 649\u00a0⃁", {
    useInnerText: true,
  });
  await expect(preview).toContainText("أكثر من النصف");
  await field(page, form.amount).fill("649");
  await expect(preview).toContainText("السعر بعد الخصم صفر");
  await field(page, form.discountKind).selectOption("percentage");
  await field(page, form.percent).fill("10");
  await expect(preview).toContainText("العميل سيدفع 584.10");
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  expect(await db.promotion.count({ where: { clubId: club.id } })).toBe(0);
});
