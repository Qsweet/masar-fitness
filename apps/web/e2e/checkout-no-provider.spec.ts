import { expect, test } from "@playwright/test";
import { choose } from "./plan-picker-support";

/**
 * الخادم الثاني: الشراء مفتوح وبلا مزوّد دفع (`PAYMENTS_MODE=off`). لا رابط إشعار ولا صفحة دفع، وصفحة
 * الطلب كما كانت قبل المرحلة 4: الخطوة التالية واتساب، ولا زر دفع (يثبته checkout.spec.ts أيضًا).
 */
const SESSION = "fake_s_00000000-0000-7000-8000-000000000000";
const ORDER_URL = /\/checkout\/orders\/[A-Za-z0-9_-]{43}$/;

function randomMobile(): string {
  return `05${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
}

for (const provider of ["fake", "moyasar", "tabby"]) {
  test(`بلا مزوّد مضبوط ⇒ رابط الإشعار 404: ${provider}`, async ({ request }) => {
    const response = await request.post(`/api/payments/webhooks/${provider}`, {
      data: { secret: "anything", secret_token: "anything", type: "payment_paid" },
    });
    expect(response.status()).toBe(404);
  });
}

for (const prefix of ["", "/en"]) {
  test(`بلا مزوّد مضبوط ⇒ صفحة الدفع التجريبية 404 (${prefix || "/"})`, async ({ page }) => {
    const response = await page.goto(`${prefix}/checkout/demo-pay/${SESSION}`);
    expect(response?.status()).toBe(404);
  });
}

test("بلا مزوّد مضبوط: لا زر دفع، وصفحة العودة تعرض الطلب كما هو بلا أي كتابة", async ({
  page,
}) => {
  await page.goto("/checkout/three-months");
  await page.getByLabel("الاسم", { exact: true }).fill("عميل بلا دفع");
  await page.getByLabel("رقم الجوال", { exact: true }).fill(randomMobile());
  await page.getByLabel("البريد الإلكتروني", { exact: true }).fill("buyer@example.com");
  await page.getByRole("button", { name: "أكّد الطلب" }).click();
  await expect(page).toHaveURL(ORDER_URL);
  const orderPath = new URL(page.url()).pathname;
  await expect(page.getByTestId("pay-now")).toHaveCount(0);
  await expect(page.getByText("الدفع الإلكتروني غير متاح بعد", { exact: false })).toBeVisible();

  await page.goto(`${orderPath}/return?id=forged&status=paid&message=APPROVED`);
  await expect(page).toHaveURL(ORDER_URL);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("طلبك محجوز");
  await expect(page.getByText("بانتظار الدفع", { exact: true })).toBeVisible();
  await expect(page.getByTestId("pay-now")).toHaveCount(0);
});

test("بريد خاطئ: الخطأ بجانب حقله والقيم محفوظة، ولا طلب", async ({ page }) => {
  await page.goto("/checkout/three-months");
  await page.getByLabel("الاسم", { exact: true }).fill("عميل ببريد خاطئ");
  await page.getByLabel("رقم الجوال", { exact: true }).fill(randomMobile());
  const email = page.getByLabel("البريد الإلكتروني", { exact: true });
  await email.fill("buyer@");
  await page.getByRole("button", { name: "أكّد الطلب" }).click();
  await expect(page.locator("#email-error")).toHaveText(
    "اكتب بريدًا إلكترونيًا صحيحًا، مثل name@example.com.",
  );
  await expect(email).toHaveAttribute("aria-invalid", "true");
  await expect(email).toHaveAttribute("autocomplete", "email");
  await expect(email).toHaveValue("buyer@");
  await expect(page).toHaveURL(/\/checkout\/three-months$/);
});

/**
 * قرار المالك «الإخفاء حتى تصل المفاتيح»: الشراء مفتوح وبلا مفاتيح تقسيط ⇒ لا اسم تابي ولا تمارا ولا ذكر
 * أقساط في أي نص ظاهر، ولا اسم مزوّد في مصدر الصفحة كله (حمولة المكوّنات داخل وسوم script منه)، وقائمة
 * «طرق الدفع» باقية بوسائلها الثابتة.
 */
const BNPL_TEXT = /تابي|تمارا|tabby|tamara|تقسيط|أقساط|قسّط|instal/iu;
/** في المصدر كله: الاسم الظاهر للمزوّد. المعرّف التقني بحروف صغيرة (`tabby`) مفتاح خاصية لا نص. */
const BNPL_NAME = /تابي|تمارا|Tabby|Tamara/u;
const BNPL_LOGO = 'img[src*="tabby"], img[src*="tamara"]';
const BNPL_FREE_PAGES = [
  { path: "/", list: null, fixed: null },
  { path: "/en", list: null, fixed: null },
  { path: "/memberships", list: "طرق الدفع", fixed: "مدى" },
  { path: "/memberships/three-months", list: "طرق الدفع", fixed: "مدى" },
  { path: "/en/memberships", list: "Payment methods", fixed: "mada" },
  { path: "/en/memberships/three-months", list: "Payment methods", fixed: "mada" },
  { path: "/checkout/three-months", list: null, fixed: null },
  { path: "/en/checkout/three-months", list: null, fixed: null },
] as const;

for (const { path, list, fixed } of BNPL_FREE_PAGES) {
  test(`بلا مفاتيح تقسيط: لا تابي ولا تمارا في نص ${path} ولا في مصدرها`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    if (list !== null) {
      const section = page.locator("section", {
        has: page.getByRole("heading", { name: list, exact: true }),
      });
      await expect(section.getByRole("listitem").filter({ hasText: fixed })).toHaveCount(1);
      await expect(section.locator("p.lead")).toHaveCount(0);
    }
    expect(await page.locator("body").innerText()).not.toMatch(BNPL_TEXT);
    expect(await page.content()).not.toMatch(BNPL_NAME);
    await expect(page.locator(BNPL_LOGO)).toHaveCount(0);
  });
}

test("بلا مفاتيح تقسيط: شريط وسائل الدفع في سلة فيها اشتراك بلا شعار تابي ولا تمارا", async ({
  page,
}) => {
  await page.goto("/");
  await choose(page, "three-months");
  await page
    .locator('#plans article[data-plan="three-months"]')
    .getByRole("button", { name: "اختر" })
    .click();
  // «اختر» يفتح صفحة الشراء مباشرة (القرار 176)، والاشتراك محفوظ في السلة
  await expect(page).toHaveURL(/\/checkout\/three-months\?added=[0-9a-f-]{36}$/);
  await page.goto("/cart");
  // الشريط مرسوم فعلًا بشعار مدى: السلة الفارغة لا ترسمه، فلا يُثبت غيابُ الشعارين شيئًا فيها
  const strip = page.locator("section", { has: page.locator('img[src*="mada"]') }).last();
  await expect(strip).toHaveAccessibleName("اختر طريقة الدفع");
  await expect(strip.locator("img")).not.toHaveCount(0);
  await expect(strip.locator(BNPL_LOGO)).toHaveCount(0);
  await expect(page.locator(BNPL_LOGO)).toHaveCount(0);
  expect(await page.locator("body").innerText()).not.toMatch(BNPL_TEXT);
  expect(await page.content()).not.toMatch(BNPL_NAME);
});
