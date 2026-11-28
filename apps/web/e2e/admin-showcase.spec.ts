import AxeBuilder from "@axe-core/playwright";
import type { Db } from "@masar/db";
import { createPlan, createPromotion } from "@masar/db/test-support";
import { expect, test, type Page } from "@playwright/test";
import { expectNotice, field } from "./admin-catalog-support";
import { formAlert, newClub, newStaff, setTheme, signIn, TEXT } from "./admin-support";
import { testDb } from "./payments-support";

/**
 * عروض الواجهة في اللوحة (القرار 116): الإنشاء بنموذج v2 وأخطاء حقوله، والقائمة بحالة كل عرض الآن،
 * والمعاينة بالبطاقة العامة وسعرها من عرض التسعير، والمبيعات قراءة بلا أزرار، وaxe في المظهرين.
 */
const text = TEXT.sales.showcase;
const form = text.form;
const WCAG_22_AA = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const AR = TEXT.content.locales.ar;
const EN = TEXT.content.locales.en;

let db: Db;

test.beforeAll(() => {
  db = testDb();
});

test.afterAll(async () => {
  await db.$disconnect();
});

async function expectAccessible(page: Page, name: string): Promise<void> {
  const results = await new AxeBuilder({ page }).withTags(WCAG_22_AA).analyze();
  const summary = results.violations.map(
    (violation) =>
      `${violation.id}: ${violation.nodes.map((node) => node.target.join(" ")).join(" | ")}`,
  );
  expect(summary, name).toEqual([]);
}

test("إنشاء عرض شراء مربوط بعرض تسعير: أخطاء الحقول، ثم القائمة والمعاينة بسعره المخصوم", async ({
  page,
}) => {
  test.slow();
  const club = await newClub(db);
  const owner = await newStaff(db, club, { withTotp: true });
  const plan = await createPlan(db, club.id, { priceMinor: 500_000, durationMonths: 12 });
  await db.product.update({ where: { id: plan.productId }, data: { nameAr: "باقة العرض" } });
  await createPromotion(db, club.id, {
    nameAr: "خصم الشتاء",
    scope: "listed_products",
    products: { create: [{ productId: plan.productId }] },
    startsAt: new Date(Date.now() - 3_600_000),
    endsAt: new Date(Date.now() + 3 * 86_400_000),
  });
  await signIn(page, owner);
  await page.goto("/admin/sales/offers");
  await expect(page.getByText(text.empty.title)).toBeVisible();
  await page.getByRole("link", { name: text.add }).first().click();

  await page.getByLabel(form.cta).selectOption("buy");
  await page.getByRole("button", { name: form.create }).click();
  await expect(formAlert(page)).toHaveText(TEXT.errors["form.fix_fields"]);
  await expect(page.getByText(TEXT.errors["showcase.product_required"])).toBeVisible();

  await field(page, `${form.title} (${AR})`).fill("عرض الشتاء");
  await field(page, `${form.title} (${EN})`).fill("Winter offer");
  await field(page, `${form.badge} (${AR})`).fill("لفترة محدودة");
  await field(page, `${form.badge} (${EN})`).fill("Limited time");
  await page.getByLabel(form.product).selectOption({ label: "باقة العرض" });
  await page.getByLabel(form.promotion).selectOption({ label: "خصم الشتاء" });
  await page.getByLabel(form.showPrice).check();
  await page.getByLabel(form.visible).check();
  await page.getByRole("button", { name: form.create }).click();
  await expectNotice(page, TEXT.notices.showcase_offer_created);

  const preview = page.getByTestId("showcase-preview");
  await expect(preview.getByTestId("offer-card")).toHaveCount(2);
  await expect(preview.getByTestId("offer-price").first()).toContainText("4,500");
  await expect(preview.getByTestId("offer-countdown").first()).toBeVisible();
  await expect(page.getByTestId("showcase-linked-note")).toBeVisible();

  await page.goto("/admin/sales/offers");
  const table = page.getByTestId("showcase-table");
  await expect(table).toContainText("عرض الشتاء");
  await expect(table).toContainText(text.states.live);
  await expect(table).toContainText(text.windowLinked);
});

test("المبيعات تقرأ العروض بلا إضافة ولا حفظ، والصفحات بلا مخالفات وصول في المظهرين", async ({
  page,
}) => {
  const club = await newClub(db);
  const owner = await newStaff(db, club, { withTotp: true });
  const sales = await newStaff(db, club, { withTotp: true, role: "sales" });
  await signIn(page, owner);
  await page.goto("/admin/sales/offers/new");
  await field(page, `${form.title} (${AR})`).fill("عرض الأصدقاء");
  await field(page, `${form.title} (${EN})`).fill("Friends offer");
  await field(page, `${form.whatsappMessage} (${AR})`).fill("مرحبًا");
  await field(page, `${form.whatsappMessage} (${EN})`).fill("Hello");
  await page.getByRole("button", { name: form.create }).click();
  await expectNotice(page, TEXT.notices.showcase_offer_created);
  const offerPath = new URL(page.url()).pathname;
  for (const theme of ["dark", "light"] as const) {
    await setTheme(page, theme);
    for (const path of ["/admin/sales/offers", offerPath, "/admin/sales/offers/new"]) {
      await page.goto(path);
      await expectAccessible(page, `${path} ${theme}`);
    }
  }
  await page.context().clearCookies();
  await signIn(page, sales);
  await page.goto("/admin/sales/offers");
  await expect(page.getByTestId("showcase-table")).toContainText(text.states.hidden);
  await expect(page.getByRole("link", { name: text.add })).toHaveCount(0);
  await page.goto(offerPath);
  await expect(page.getByText(form.readOnly)).toBeVisible();
  await expect(page.getByRole("button", { name: form.save })).toHaveCount(0);
  const denied = await page.goto("/admin/sales/offers/new");
  expect(denied?.status()).toBe(404);
});
