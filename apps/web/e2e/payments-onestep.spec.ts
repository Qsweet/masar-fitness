import AxeBuilder from "@axe-core/playwright";
import type { Db } from "@masar/db";
import { expect, test } from "@playwright/test";
import { choose } from "./plan-picker-support";
import {
  DEMO_URL,
  ORDER_URL,
  fillBuyer,
  orderFacts,
  orderOfDemoPage,
  randomIp,
  randomMobile,
  sendTwice,
  testDb,
} from "./payments-support";

/**
 * صفحة الدفع الواحدة (القرار 176) على الخادم الثالث (الشراء مفتوح ومزوّد الاختبار): «اختر» ← صفحة واحدة
 * فيها الملخص والبيانات والكوبون وطريقة الدفع وزر «ادفع [المبلغ]» ← صفحة المزوّد. لا شبكة خارجية ولا مال.
 */
const WCAG_22_AA = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const PAY = { ar: /^ادفع 699 /u, en: /^Pay 699 /u } as const;
let db: Db;

test.beforeAll(() => {
  db = testDb();
});

test.afterAll(async () => {
  await db.$disconnect();
});

test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-forwarded-for": randomIp() });
});

function e164(mobile: string): string {
  return `+966${mobile.slice(1)}`;
}

function ordersOf(mobile: string): Promise<number> {
  return db.order.count({ where: { customerPhoneE164: e164(mobile) } });
}

test("«اختر» ← صفحة واحدة مغلقة ← «ادفع» ← صفحة المزوّد: نقرتان وصفحتان حتى الدفع", async ({
  page,
}) => {
  const mobile = randomMobile();
  await page.goto("/");
  await choose(page, "three-months");
  await page
    .locator('#plans article[data-plan="three-months"]')
    .getByRole("button", { name: "اختر" })
    .click();
  await expect(page).toHaveURL(/\/checkout\/three-months\?added=[0-9a-f-]{36}$/);

  // صفحة مغلقة على هدفها: شعار ورابط مساعدة وروابط قانونية، بلا قائمة ولا تذييل ولا محادثة عائمة
  await expect(page.getByRole("banner").getByRole("link")).toHaveCount(2);
  await expect(page.getByTestId("checkout-help")).toHaveAttribute("href", /wa\.me/);
  await expect(page.getByRole("navigation")).toHaveCount(0);
  await expect(page.getByRole("contentinfo").getByRole("link")).toHaveText(["سياسة الخصوصية"]);
  // زر واحد يرسل نموذج الدفع، ومبلغه مبلغ الملخص المحسوب على الخادم
  await expect(page.getByTestId("order-total")).toContainText("699 ⃁");
  await expect(page.getByRole("button", { name: PAY.ar })).toBeVisible();
  await expect(page.getByRole("button", { name: "أكّد الطلب" })).toHaveCount(0);
  await expect(page.locator('form button[type="submit"]:visible')).toHaveCount(1);
  // طريقة مفعّلة واحدة: لا اختيار وهمي، ولا اسم مزوّد تقسيط في المصدر
  await expect(page.getByRole("radio")).toHaveCount(0);
  await expect(page.locator('input[type="hidden"][name="method"]')).toHaveValue("moyasar");
  expect(await page.content()).not.toMatch(/تابي|تمارا|Tabby|Tamara/u);
  // باقة أقصر من سنة تبدأ يوم الدفع: تنبيه مزايا السنوي قبل الدفع (القرار 143)
  await expect(page.getByTestId("annual-notice")).toContainText("إن كان لك اشتراك سنوي ساري");
  const axe = await new AxeBuilder({ page }).withTags(WCAG_22_AA).analyze();
  expect(axe.violations.map((violation) => violation.id)).toEqual([]);

  await fillBuyer(page, "", mobile);
  await page.getByRole("button", { name: PAY.ar }).click();
  const order = await orderOfDemoPage(page, db);
  await expect(page.getByTestId("demo-amount")).toContainText("699 ⃁");
  expect(await orderFacts(db, order.orderId)).toMatchObject({
    status: "pending_payment",
    memberships: 0,
    attempts: [{ status: "pending", settlementResult: null }],
  });

  // التفعيل بتحقق الخادم من المزوّد عند العودة، مرة واحدة
  await page.getByRole("button", { name: "دفع ناجح" }).click();
  await expect(page).toHaveURL(ORDER_URL);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("تم دفع طلبك");
  expect(await orderFacts(db, order.orderId)).toEqual({
    status: "fulfilled",
    memberships: 1,
    paymentVerified: 1,
    attempts: [{ status: "captured", settlementResult: "paid" }],
    incidents: [],
  });
  expect(await ordersOf(mobile)).toBe(1);
  // الطلب أُنشئ ⇒ السلة فارغة، ورابطها لا يظهر في الرأس إلا وفيها شيء (القرار 175)
  await page.goto("/cart");
  await expect(page.getByRole("heading", { name: "سلتك فارغة" })).toBeVisible();
  await expect(page.getByRole("link", { name: /^السلة/ })).toHaveCount(0);
});

test("باقة سنوية: لا تنبيه مزايا السنوي", async ({ page }) => {
  await page.goto("/checkout/one-year");
  await expect(page.getByRole("button", { name: /^ادفع 1,499 /u })).toBeVisible();
  await expect(page.getByTestId("annual-notice")).toHaveCount(0);
});

test("ضغطتان على «ادفع»: طلب واحد ومحاولة واحدة وجلسة واحدة", async ({ page }) => {
  const mobile = randomMobile();
  const destinations: string[] = [];
  await page.goto("/checkout/six-months");
  await sendTwice(page, "/checkout/six-months", destinations);
  await fillBuyer(page, "", mobile);
  await page.getByRole("button", { name: /^ادفع 999 /u }).dblclick();

  const order = await orderOfDemoPage(page, db);
  expect(destinations).toHaveLength(2);
  expect(destinations[0]).toContain("/checkout/demo-pay/fake_s_");
  expect(new Set(destinations).size).toBe(1);
  expect(await ordersOf(mobile)).toBe(1);
  expect((await orderFacts(db, order.orderId)).attempts).toEqual([
    { status: "pending", settlementResult: null },
  ]);
});

test("دفع فاشل ثم إعادة المحاولة من صفحة الطلب: الطلب نفسه يُدفع، بلا طلب ثانٍ", async ({
  page,
}) => {
  const mobile = randomMobile();
  await page.goto("/checkout/three-months");
  await fillBuyer(page, "", mobile);
  await page.getByRole("button", { name: PAY.ar }).click();
  const order = await orderOfDemoPage(page, db);

  await page.getByRole("button", { name: "دفع فاشل" }).click();
  await expect(page).toHaveURL(ORDER_URL);
  expect(new URL(page.url()).pathname).toBe(order.orderPath);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("طلبك محجوز");
  expect(await orderFacts(db, order.orderId)).toMatchObject({
    status: "pending_payment",
    memberships: 0,
  });

  await page.getByTestId("pay-now").click();
  await expect(page).toHaveURL(DEMO_URL);
  await page.getByRole("button", { name: "دفع ناجح" }).click();
  await expect(page).toHaveURL(ORDER_URL);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("تم دفع طلبك");
  expect(await orderFacts(db, order.orderId)).toMatchObject({
    status: "fulfilled",
    memberships: 1,
    paymentVerified: 1,
  });
  expect(await ordersOf(mobile)).toBe(1);
});

test("كوبون: تحديث الملخص لا يمحو ما كُتب، والزر والمزوّد بالمبلغ بعد الخصم", async ({ page }) => {
  const mobile = randomMobile();
  await page.goto("/checkout/six-months");
  await fillBuyer(page, "", mobile);
  await page.locator("details summary").click();
  await page.getByLabel("كوبون الخصم").fill("demo10");
  await page.getByRole("button", { name: "حدّث الملخص" }).click();
  await expect(page).toHaveURL(/coupon=demo10/);

  // 999 − 10% = 899.10، من الخادم في الملخص وفي الزر
  await expect(page.getByTestId("order-total")).toContainText("899.10 ⃁");
  await expect(page.getByTestId("confirm-total")).toContainText("899.10 ⃁");
  await expect(page.locator("#buyer-name")).toHaveValue("عميل الدفع");
  await expect(page.locator("#buyer-mobile")).toHaveValue(mobile);
  await expect(page.locator("#buyer-email")).toHaveValue("buyer@example.com");

  await page.getByRole("button", { name: /^ادفع 899\.10 /u }).click();
  const order = await orderOfDemoPage(page, db);
  await expect(page.getByTestId("demo-amount")).toContainText("899.10 ⃁");
  const stored = await db.order.findUniqueOrThrow({ where: { id: order.orderId } });
  expect(stored.totalMinor).toBe(89_910);
});

test("رجوع المتصفح ثم تحديث الصفحة: الإرسال يعود إلى الطلب نفسه والجلسة نفسها", async ({
  page,
}) => {
  const mobile = randomMobile();
  await page.goto("/checkout/three-months");
  await fillBuyer(page, "", mobile);
  await page.getByRole("button", { name: PAY.ar }).click();
  const order = await orderOfDemoPage(page, db);
  const session = new URL(page.url()).pathname;

  // رجوع من صفحة المزوّد
  await page.goBack();
  await expect(page).toHaveURL(/\/checkout\/three-months$/);
  await fillBuyer(page, "", mobile);
  await page.getByRole("button", { name: PAY.ar }).click();
  await expect(page).toHaveURL(DEMO_URL);
  expect(new URL(page.url()).pathname).toBe(session);

  // تحميل جديد كامل للصفحة (مفتاح النموذج يُرسم من جديد)
  await page.goto("/checkout/three-months");
  await fillBuyer(page, "", mobile);
  await page.getByRole("button", { name: PAY.ar }).click();
  await expect(page).toHaveURL(DEMO_URL);
  expect(new URL(page.url()).pathname).toBe(session);

  expect(await ordersOf(mobile)).toBe(1);
  expect((await orderFacts(db, order.orderId)).attempts).toHaveLength(1);
});

test("صفحة أعادها المتصفح من ذاكرة الرجوع: زر الدفع يعود يعمل، والطلب واحد", async ({ page }) => {
  const mobile = randomMobile();
  await page.goto("/checkout/three-months");
  await fillBuyer(page, "", mobile);
  // الخادم ينشئ الطلب والرد لا يصل إلى الصفحة: الزر معطَّل كما تُجمَّد الصفحة لحظة التحويل
  // قطع الطلب قبل وصول رده يُضيع كوكي الطلب القائم، فينتظر الاختبار الرد قبل فك الاعتراض
  let answered = (): void => undefined;
  const answer = new Promise<void>((resolve) => {
    answered = resolve;
  });
  await page.route(
    (url) => url.pathname === "/checkout/three-months",
    async (route) => {
      if (route.request().method() !== "POST") {
        await route.continue();
        return;
      }
      await route.fetch({ maxRedirects: 0 });
      answered();
    },
  );
  await page.getByRole("button", { name: PAY.ar }).click();
  await answer;
  expect(await ordersOf(mobile)).toBe(1);
  await expect(page.getByRole("button", { name: "جارٍ فتح صفحة الدفع…" })).toBeDisabled();
  await page.unrouteAll({ behavior: "ignoreErrors" });

  const reloaded = page.waitForEvent("load");
  await page.evaluate(() => {
    window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
  });
  await reloaded;
  await expect(page.getByRole("button", { name: PAY.ar })).toBeEnabled();
  await fillBuyer(page, "", mobile);
  await page.getByRole("button", { name: PAY.ar }).click();
  const order = await orderOfDemoPage(page, db);
  expect(await ordersOf(mobile)).toBe(1);
  expect((await orderFacts(db, order.orderId)).attempts).toHaveLength(1);
});

test("بعد الدفع: شراء جديد من الصفحة نفسها طلب جديد لا عودة إلى المدفوع", async ({ page }) => {
  const mobile = randomMobile();
  await page.goto("/checkout/three-months");
  await fillBuyer(page, "", mobile);
  await page.getByRole("button", { name: PAY.ar }).click();
  const first = await orderOfDemoPage(page, db);
  await page.getByRole("button", { name: "دفع ناجح" }).click();
  await expect(page).toHaveURL(ORDER_URL);

  await page.goto("/checkout/three-months");
  await fillBuyer(page, "", mobile);
  await page.getByRole("button", { name: PAY.ar }).click();
  const second = await orderOfDemoPage(page, db);
  expect(second.orderId).not.toBe(first.orderId);
  expect(await orderFacts(db, first.orderId)).toMatchObject({
    status: "fulfilled",
    memberships: 1,
  });
});

test("بيانات خاطئة: الخطأ بجانب حقله والقيم محفوظة، ولا طلب ولا دفع", async ({ page }) => {
  await page.goto("/checkout/three-months");
  await fillBuyer(page, "", "12345");
  await page.getByRole("button", { name: PAY.ar }).click();
  await expect(page.locator("#mobile-error")).toHaveText(
    "اكتب رقم جوال سعودي صحيحًا، مثل 05XXXXXXXX.",
  );
  await expect(page.getByRole("alert").filter({ hasText: "راجع ما يلي" })).toContainText(
    "راجع ما يلي ثم اضغط «ادفع» مرة أخرى:",
  );
  await expect(page.locator("#buyer-name")).toHaveValue("عميل الدفع");
  await expect(page).toHaveURL(/\/checkout\/three-months$/);
});

test("بالإنجليزية: الزر بمبلغه، وصفحة المزوّد بلغة العميل", async ({ page }) => {
  await page.goto("/en/checkout/three-months");
  await expect(page.getByRole("contentinfo").getByRole("link")).toHaveText(["Privacy Policy"]);
  await fillBuyer(page, "/en", randomMobile());
  await page.getByRole("button", { name: PAY.en }).click();
  await expect(page).toHaveURL(/\/en\/checkout\/demo-pay\/fake_s_/);
  const order = await orderOfDemoPage(page, db);
  expect(order.orderPath).toMatch(/^\/en\/checkout\/orders\//u);
});

test("JavaScript بطيء: الإرسال قبل اكتمال تحميله نموذج عادي، وضغطتاه طلب واحد", async ({
  page,
}) => {
  const mobile = randomMobile();
  const SLOW_MS = 4_000;
  // السكربتات تتأخر: الصفحة مرسومة من الخادم والنموذج يُرسل قبل أن يعمل React
  await page.route(/\/_next\/static\/.*\.js/u, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, SLOW_MS));
    await route.continue();
  });
  const destinations: string[] = [];
  await page.goto("/checkout/three-months", { waitUntil: "commit" });
  await sendTwice(page, "/checkout/three-months", destinations);
  await fillBuyer(page, "", mobile);
  await page.getByLabel("رقم الجوال", { exact: true }).press("Enter");

  const order = await orderOfDemoPage(page, db);
  expect(destinations).toHaveLength(2);
  expect(new Set(destinations).size).toBe(1);
  expect(await ordersOf(mobile)).toBe(1);
  expect((await orderFacts(db, order.orderId)).attempts).toHaveLength(1);
});

test.describe("صفحة الدفع الواحدة وJavaScript معطَّل", () => {
  test.use({ javaScriptEnabled: false });

  test("«اختر» ثم الكوبون ثم «ادفع» بنماذج HTML عادية", async ({ page }) => {
    const mobile = randomMobile();
    await page.goto("/");
    await choose(page, "six-months");
    await page
      .locator('#plans article[data-plan="six-months"]')
      .getByRole("button", { name: "اختر" })
      .press("Enter");
    await expect(page).toHaveURL(/\/checkout\/six-months\?added=/);
    await page.locator("details summary").press("Enter");
    await page.getByLabel("كوبون الخصم").fill("DEMO10");
    await page.getByLabel("كوبون الخصم").press("Enter");
    // رقم الضغطة يبقى في الرابط بعد تحديث الملخص
    await expect(page).toHaveURL(/added=[0-9a-f-]{36}/);
    await expect(page).toHaveURL(/coupon=DEMO10/);
    await expect(page.getByTestId("confirm-total")).toContainText("899.10 ⃁");

    await fillBuyer(page, "", mobile);
    await page.getByLabel("رقم الجوال", { exact: true }).press("Enter");
    const order = await orderOfDemoPage(page, db);
    await expect(page.getByTestId("demo-amount")).toContainText("899.10 ⃁");
    await page.getByRole("button", { name: "دفع ناجح" }).press("Enter");
    await expect(page).toHaveURL(ORDER_URL);
    expect(await orderFacts(db, order.orderId)).toMatchObject({
      status: "fulfilled",
      memberships: 1,
    });
    expect(await ordersOf(mobile)).toBe(1);
  });
});
