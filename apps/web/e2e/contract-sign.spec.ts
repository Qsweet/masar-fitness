import type { Db } from "@masar/db";
import { expect, test, type Page } from "@playwright/test";
import { contractAr } from "../src/i18n/dictionaries/contract-ar";
import { legalPage, publishLegalPages, type LegalAuthor } from "../src/test/legal-publisher";
import { newStaff, signIn, TEXT } from "./admin-support";
import {
  CLUB_TEXT,
  consent,
  contractAuthor,
  contractText,
  expectClean,
  hideContracts,
  sign,
  signature,
  SIGNATURE,
  SIZES,
  stranger,
} from "./contract-support";
import { ADMIN_PORT_OFFSET, PAYMENTS_PORT_OFFSET } from "./online-env";
import {
  DEMO_URL,
  fillBuyer,
  ORDER_URL,
  orderOfDemoPage,
  randomIp,
  randomMobile,
  testDb,
} from "./payments-support";
import {
  clubDay,
  expectNoOverflow,
  field,
  openSetting,
  publish,
  saveSetting,
  shot,
} from "./settings-support";

/**
 * توقيع العقد قبل الدفع (القرار 183) بمزوّد الاختبار: قبل النشر الشراء كما كان، وبعده لا يكتمل بلا توقيع،
 * والنسخة لصاحب الطلب وللموظف. ينشر العقد على نادي الموقع بنص اختبار ثم يخفيه في آخره. الترتيب مقصود.
 */
const CLUB_NEXT = "بند اختبار بعد التعديل لا قيمة قانونية له.";
/** تهجئة أخرى للاسم نفسه. */
const OTHER_SPELLING = "ساره العتيبي";
const { form, errors, copy, existing } = contractAr;

let db: Db;
let author: LegalAuthor;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  db = testDb();
  author = await contractAuthor(db);
});

test.afterAll(async () => {
  await hideContracts(author);
  await db.$disconnect();
});

test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-forwarded-for": randomIp() });
});

const payButton = (page: Page) => page.getByTestId("pay-submit");
const adminUrl = (page: Page, path: string) => {
  const url = new URL(path, page.url());
  url.port = String(Number(url.port) - PAYMENTS_PORT_OFFSET + ADMIN_PORT_OFFSET);
  return url.toString();
};

test("قبل النشر: لا عقد ولا توقيع في الصفحة، والشراء يصل إلى الدفع كما كان", async ({ page }) => {
  expect((await page.goto("/contract"))?.status()).toBe(404);
  expect((await page.goto("/online/contract"))?.status()).toBe(404);
  await page.goto("/checkout/three-months");
  await fillBuyer(page, "", randomMobile());
  await expect(contractText(page)).toHaveCount(0);
  await expect(page.locator('[name="signature"], [name="contractVersion"]')).toHaveCount(0);
  await payButton(page).click();
  const order = await orderOfDemoPage(page, db);
  expect(await db.orderContract.count({ where: { orderId: order.orderId } })).toBe(0);
  await page.goto(order.orderPath);
  await expect(page.getByTestId("order-reference")).toHaveText(order.reference);
  await expect(page.getByRole("link", { name: copy.open })).toHaveCount(0);
  expect((await page.goto(`${order.orderPath}/contract`))?.status()).toBe(404);
});

test("المدير يكتب العقد في اللوحة وينشره، فيظهر في صفحته المستقلة", async ({ page }) => {
  await page.goto("/");
  const origin = new URL(page.url()).origin;
  const staff = await newStaff(db, { id: author.clubId }, { role: "manager", withTotp: true });
  const admin = await page
    .context()
    .browser()
    ?.newContext({ baseURL: adminUrl(page, "/") });
  if (!admin) throw new Error("no browser");
  const panel = await admin.newPage();
  await panel.setExtraHTTPHeaders({ "x-forwarded-for": randomIp() });
  await signIn(panel, staff);
  await openSetting(panel, "legal.contract");
  await expect(panel.getByRole("heading", { level: 1 })).toContainText("عقد النادي");
  await panel.getByRole("button", { name: TEXT.settings.form.add }).click();
  await field(panel, "sections.0.heading.ar").fill("قسم اختبار");
  await field(panel, "sections.0.body.ar").fill(CLUB_TEXT);
  await field(panel, "updatedOn").fill(clubDay(0));
  await field(panel, "reviewed").check();
  await field(panel, "published").check();
  await saveSetting(panel);
  // المسودة لا تظهر لأحد قبل النشر
  expect((await page.goto(`${origin}/contract`))?.status()).toBe(404);
  await publish(panel);
  await admin.close();
  expect((await page.goto(`${origin}/contract`))?.status()).toBe(200);
  await expect(page.getByTestId("legal-body")).toContainText(CLUB_TEXT);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/u);
  expect((await page.goto("/online/contract"))?.status()).toBe(404);
});

for (const size of SIZES) {
  const at = String(size.width);

  test(`${at}: بلا توقيع لا طلب، وبه يصل إلى الدفع، ونسخته لصاحب الطلب وحده`, async ({
    page,
    browser,
  }) => {
    await page.setViewportSize(size);
    const mobile = randomMobile();
    await page.goto("/checkout/three-months");
    await expect(contractText(page)).toContainText(CLUB_TEXT);
    await expect(consent(page)).not.toBeChecked();
    await expectClean(page, `contract-checkout-${at}`);
    await page.getByText(form.read, { exact: true }).click();
    await expect(contractText(page)).toBeHidden();
    await page.getByText(form.read, { exact: true }).click();
    await expect(page.getByRole("link", { name: form.openPage })).toHaveAttribute(
      "href",
      "/contract",
    );

    await fillBuyer(page, "", mobile);
    await signature(page).fill("سارة");
    await payButton(page).click();
    await expect(page.locator("#signature-error")).toHaveText(
      errors["contract.signature_required"],
    );
    await expect(page.locator("#contract-error")).toHaveText(errors["contract.consent_required"]);
    await expect(page.locator("#buyer-mobile")).toHaveValue(mobile);
    const phone = `+966${mobile.slice(1)}`;
    expect(await db.order.count({ where: { customerPhoneE164: phone } })).toBe(0);
    await expectClean(page, `contract-errors-${at}`);

    const urls: string[] = [];
    page.on("request", (request) => urls.push(request.url()));
    await sign(page);
    await payButton(page).click();
    const order = await orderOfDemoPage(page, db);
    await page.getByRole("button", { name: "دفع ناجح" }).click();
    await expect(page).toHaveURL(ORDER_URL);
    await page.getByRole("link", { name: copy.open }).click();
    await expect(page).toHaveURL(/\/contract$/u);
    const signed = page.getByTestId("signed-contract");
    await expect(signed).toContainText(CLUB_TEXT);
    await expect(signed).toContainText(SIGNATURE);
    await expect(signed).toContainText(order.reference);
    await expect(signed).not.toContainText(copy.unpaid);
    await expect(page.getByRole("button", { name: copy.print })).toBeVisible();
    await expectClean(page, `contract-copy-${at}`);
    expect(urls.map(decodeURIComponent).filter((url) => url.includes("سارة"))).toEqual([]);

    // على الورق: العقد وحده
    await page.emulateMedia({ media: "print" });
    await expect(signed).toBeVisible();
    await expect(page.getByRole("banner")).toBeHidden();
    await expect(page.getByRole("contentinfo")).toBeHidden();
    await expect(page.getByRole("button", { name: copy.print })).toBeHidden();
    await page.emulateMedia({ media: "screen" });

    // الرابط هو المفتاح كصفحة الطلب نفسها: رمز بغير حرفه الأخير لا يفتح شيئًا
    const reply = await page.request.get(page.url());
    expect(reply.headers()["cache-control"]).toContain("no-store");
    const forged = page
      .url()
      .replace(/.\/contract$/u, (tail) => (tail.startsWith("A") ? "B/contract" : "A/contract"));
    const other = await stranger(browser, forged);
    expect(other.status).toBe(404);
    await expect(other.page.getByText(SIGNATURE)).toHaveCount(0);
    await other.close();
  });
}

test("تغيّر العقد والصفحة مفتوحة: يظهر النص الجديد وما كُتب باقٍ، ثم يُوقَّع", async ({ page }) => {
  await page.goto("/checkout/three-months");
  await fillBuyer(page, "", randomMobile());
  await sign(page);
  await publishLegalPages(author, { "legal.contract": legalPage(CLUB_NEXT) });
  await payButton(page).click();
  await expect(page.locator("#contract-error")).toHaveText(errors["contract.text_changed"]);
  await expect(contractText(page)).toContainText(CLUB_NEXT);
  await expect(signature(page)).toHaveValue(SIGNATURE);
  await expect(consent(page)).not.toBeChecked();
  await consent(page).check();
  await payButton(page).click();
  const order = await orderOfDemoPage(page, db);
  await page.goto(`${order.orderPath}/contract`);
  await expect(page.getByTestId("signed-contract")).toContainText(CLUB_NEXT);
  await expect(page.getByTestId("signed-contract")).toContainText(copy.unpaid);
});

for (const size of SIZES) {
  const at = String(size.width);

  test(`${at}: موافقة على نص سابق لا تبقى محددة على نص جديد بعد تحديث الملخص`, async ({ page }) => {
    await page.setViewportSize(size);
    const stamp = `بند اختبار ${at} لا قيمة قانونية له.`;
    await page.goto("/checkout/three-months");
    await sign(page);
    await publishLegalPages(author, { "legal.contract": legalPage(stamp) });
    // كوبون فارغ: تنقل بلا إعادة تحميل لا يغيّر السعر، والنموذج نفسه باقٍ
    await page.getByText("الإضافات والكوبون", { exact: true }).click();
    await page.getByLabel("كوبون الخصم").press("Enter");
    await expect(contractText(page)).toContainText(stamp);
    await expect(signature(page)).toHaveValue(SIGNATURE);
    await expect(consent(page)).not.toBeChecked();
    await publishLegalPages(author, { "legal.contract": legalPage(CLUB_NEXT) });
  });

  test(`${at}: الرجوع من صفحة الدفع: الاسم محفوظ، وتهجئة أخرى تعود إلى الطلب القائم`, async ({
    page,
    context,
    browser,
  }) => {
    await page.setViewportSize(size);
    const mobile = randomMobile();
    await page.goto("/checkout/three-months");
    await fillBuyer(page, "", mobile);
    await sign(page);
    await payButton(page).click();
    const order = await orderOfDemoPage(page, db);
    const orders = { customerPhoneE164: `+966${mobile.slice(1)}` };

    const urls: string[] = [];
    page.on("request", (request) => urls.push(decodeURIComponent(request.url())));
    const reply = await page.goto("/checkout/three-months");
    expect(reply?.headers()["cache-control"]).toContain("no-store");
    await expect(signature(page)).toHaveValue(SIGNATURE);
    await expect(consent(page)).not.toBeChecked();
    // متصفح آخر بلا كوكي النية لا يرى الاسم
    const other = await stranger(browser, page.url());
    await expect(signature(other.page)).toHaveValue("");
    await other.close();

    await fillBuyer(page, "", mobile);
    await signature(page).fill(OTHER_SPELLING);
    await consent(page).check();
    await payButton(page).click();
    await expect(page.getByTestId("signed-notice")).toContainText(
      existing.notice.replace("{name}", SIGNATURE),
    );
    await expect(page.getByTestId("order-reference")).toHaveText(order.reference);
    await expect(page.getByRole("link", { name: copy.open })).toBeVisible();
    await expectClean(page, `contract-existing-${at}`);
    expect(await db.order.count({ where: orders })).toBe(1);
    expect(await db.paymentAttempt.count({ where: { order: orders } })).toBe(1);
    const cookies = decodeURIComponent(JSON.stringify(await context.cookies()));
    for (const name of [SIGNATURE, OTHER_SPELLING]) {
      expect(urls.filter((url) => url.includes(name))).toEqual([]);
      expect(cookies).not.toContain(name);
    }

    // الاسم المحفوظ نفسه يكمل الجلسة المفتوحة نفسها
    await page.goto("/checkout/three-months");
    await fillBuyer(page, "", mobile);
    await consent(page).check();
    await payButton(page).click();
    expect((await orderOfDemoPage(page, db)).orderId).toBe(order.orderId);
    expect(await db.order.count({ where: orders })).toBe(1);
    expect(await db.paymentAttempt.count({ where: { order: orders } })).toBe(1);
  });
}

test("الموظف بصلاحية الطلبات يرى النسخة في صفحة الطلب", async ({ page }) => {
  const { orderId } = await db.orderContract.findFirstOrThrow({ orderBy: { signedAt: "desc" } });
  await page.goto("/");
  const origin = adminUrl(page, "/");
  await page.goto(origin);
  const context = await page.context().browser()?.newContext({ baseURL: origin });
  if (!context) throw new Error("no browser");
  const panel = await context.newPage();
  await panel.setExtraHTTPHeaders({ "x-forwarded-for": randomIp() });
  await signIn(panel, await newStaff(db, { id: author.clubId }, { role: "sales", withTotp: true }));
  await panel.goto(`/admin/sales/orders/${orderId}`);
  await expect(panel.getByTestId("order-contract")).toContainText(SIGNATURE);
  await panel.getByRole("link", { name: TEXT.sales.orders.detail.contractOpen }).click();
  await expect(panel.getByTestId("signed-contract")).toContainText(CLUB_NEXT);
  await expectNoOverflow(panel, "نسخة العقد في اللوحة");
  await shot(panel, "contract-admin");
  await context.close();
});

test.describe("بلا JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  // فحص الثبات قبل النقر لا يعمل بلا JavaScript: لوحة المفاتيح تعمل، وهي تفاعل حقيقي
  test("الرفض بنصه ثم التوقيع حتى الدفع ونسخة العقد", async ({ page }) => {
    await page.goto("/checkout/three-months");
    await fillBuyer(page, "", randomMobile());
    await page.locator("#buyer-mobile").press("Enter");
    await expect(page.locator("#signature-error")).toHaveText(
      errors["contract.signature_required"],
    );
    await expect(contractText(page)).toContainText(CLUB_NEXT);
    await signature(page).fill(SIGNATURE);
    await consent(page).press("Space");
    await page.locator("#buyer-mobile").press("Enter");
    const order = await orderOfDemoPage(page, db);
    await page.goto(`${order.orderPath}/contract`);
    await expect(page.getByTestId("signed-contract")).toContainText(SIGNATURE);
  });

  test("العقد تغيّر بعد فتح الصفحة: تعود بالنص الجديد وتُقبل بعده", async ({ page }) => {
    await page.goto("/checkout/three-months");
    await fillBuyer(page, "", randomMobile());
    await signature(page).fill(SIGNATURE);
    await consent(page).press("Space");
    await publishLegalPages(author, { "legal.contract": legalPage(CLUB_TEXT) });
    await page.locator("#buyer-mobile").press("Enter");
    await expect(page.locator("#contract-error")).toHaveText(errors["contract.text_changed"]);
    await expect(contractText(page)).toContainText(CLUB_TEXT);
    await consent(page).press("Space");
    await page.locator("#buyer-mobile").press("Enter");
    await expect(page).toHaveURL(DEMO_URL);
  });
});
