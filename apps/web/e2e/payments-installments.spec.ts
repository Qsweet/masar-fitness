import type { Db } from "@masar/db";
import { setInstallmentsEnabled } from "@masar/db/test-support";
import { expect, test } from "@playwright/test";
import { installmentsAr as text } from "../src/i18n/dictionaries/installments-ar";
import { legalPage, publishLegalPages, type LegalAuthor } from "../src/test/legal-publisher";
import { contractAuthor, expectClean } from "./contract-support";
import { DEMO_URL, orderOfDemoPage, payDemo, signedInCustomer, testDb } from "./payments-support";

/**
 * التقسيط المباشر في الموقع (القرار 220): غائب حتى يُفتح وتُنشر شروطه، ثم سطر البطاقة وقسم الخطة الذي يتبدل
 * بلا JavaScript. يفتحه على نادي الموقع بنص اختبار ثم يغلقه. الترتيب مقصود.
 */
const MEMBERSHIPS = "/memberships";
const TERMS = "/installment-terms";
const FIRST_PAYMENT = 29_900;
const TERMS_TEXT = "بند تقسيط للاختبار لا قيمة قانونية له.";

let db: Db;
let author: LegalAuthor;

async function hideInstallments(): Promise<void> {
  await setInstallmentsEnabled(db, author.clubId, false);
  await publishLegalPages(author, { "legal.installments": legalPage("", false) });
}

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  db = testDb();
  author = await contractAuthor(db);
  await hideInstallments();
});

test.afterAll(async () => {
  await hideInstallments();
  await db.$disconnect();
});

// ظهور الأقسام مع التمرير يخفّف لون النص لحظة الفحص
test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
});

test("مغلق: لا قسم ولا سطر ولا صفحة شروط", async ({ page }) => {
  await page.goto(MEMBERSHIPS);
  await expect(page.locator("#installments")).toHaveCount(0);
  await expect(page.getByText("أسبوعيًا أو شهريًا")).toHaveCount(0);
  expect((await page.goto(TERMS))?.status()).toBe(404);
});

test("مفتوح بلا شروط منشورة: لا يظهر شيء", async ({ page }) => {
  await setInstallmentsEnabled(db, author.clubId, true);
  await page.goto(MEMBERSHIPS);
  await expect(page.locator("#installments")).toHaveCount(0);
});

test("مفتوح: القسم يتبدل بالباقة والتكرار، والزر يحمل الاختيار", async ({ page }) => {
  await publishLegalPages(author, { "legal.installments": legalPage(TERMS_TEXT, true) });
  await page.goto(MEMBERSHIPS);
  const section = page.locator("#installments");
  const action = section.getByRole("link", { name: text.action });
  await expect(action).toHaveCount(1);
  await expect(action).toHaveAttribute("href", /pay=monthly$/u);
  await section.scrollIntoViewIfNeeded();
  await expectClean(page, "installments-monthly");
  await section.getByRole("radio", { name: text.frequencies.weekly }).check({ force: true });
  await expect(action).toHaveAttribute("href", /pay=weekly$/u);
  await expectClean(page, "installments-weekly");
  await page.goto(TERMS);
  await expect(page.getByText(TERMS_TEXT)).toBeVisible();
});

test("الشراء: يدخل بجواله، يوافق، يدفع الأولى وحدها، ثم الدفعة التالية من صفحة طلبه", async ({
  page,
  context,
  baseURL,
}) => {
  await page.goto("/checkout/one-year");
  await page.getByRole("link", { name: text.checkout.planLabel.monthly }).click();
  await expect(page.getByRole("heading", { name: text.checkout.signInTitle })).toBeVisible();
  await expect(page.getByRole("link", { name: text.checkout.signInAction })).toHaveAttribute(
    "href",
    /account\?buy=one-year&pay=monthly$/u,
  );
  await expectClean(page, "installments-sign-in");

  const { customerId } = await signedInCustomer(context, db, author.clubId, baseURL ?? "");
  await page.reload();
  await page.getByLabel("الاسم", { exact: true }).fill("عميل التقسيط");
  await page.getByLabel("البريد الإلكتروني", { exact: true }).fill("buyer@example.com");
  await expect(page.getByTestId("confirm-total")).toContainText("299");
  await page.getByTestId("pay-submit").click();
  await expect(page.locator("#planConsent-error")).toBeVisible();
  await expectClean(page, "installments-checkout");
  await page.getByRole("checkbox", { name: /شروط التقسيط/u }).check();
  await page.getByTestId("pay-submit").click();

  const placed = await orderOfDemoPage(page, db);
  const plan = await db.installmentPlan.findUniqueOrThrow({
    where: { orderId: placed.orderId },
    include: { order: true, installments: { orderBy: { sequence: "asc" } } },
  });
  expect(plan).toMatchObject({ customerId, frequency: "monthly", signerName: "عميل التقسيط" });
  expect(plan.order.firstPaymentMinor).toBe(FIRST_PAYMENT);
  await payDemo(page);
  await expect(page.getByRole("heading", { name: text.order.title })).toBeVisible();
  await expectClean(page, "installments-order");

  await page.getByTestId("pay-installment").click();
  await expect(page).toHaveURL(DEMO_URL);
  const attempt = await db.paymentAttempt.findFirstOrThrow({
    where: { orderId: placed.orderId, installmentSequence: 1 },
  });
  expect(attempt.amountMinor).toBe(plan.installments[0]?.amountMinor);
  await payDemo(page);
  await expect(page.locator("li[data-paid]")).toHaveCount(1);
  await page.goto("/account");
  await expect(page.getByRole("heading", { name: new RegExp(text.order.next, "u") })).toBeVisible();
});
