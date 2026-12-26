import { createHash, randomBytes, randomUUID } from "node:crypto";
import { oldestClubId, type Db } from "@masar/db";
import { createApprovedDigitalProgram } from "@masar/db/test-support";
import { toAsciiDigits } from "@masar/domain";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { demoProgram } from "../src/features/online/demo-program";
import { online as t } from "../src/i18n/dictionaries/online-ar";
import { onlineLegal } from "../src/i18n/dictionaries/online-legal-ar";
import { periodText } from "../src/i18n/dictionaries/online-period-ar";
import { newStaff, signIn, TEXT } from "./admin-support";
import { ADMIN_PORT_OFFSET, PAYMENTS_PORT_OFFSET } from "./online-env";
import { DEMO_URL, randomIp, randomMobile, testDb } from "./payments-support";
import {
  clubDay,
  expectNoOverflow,
  field,
  openSetting,
  publish,
  revertSetting,
  saveSetting,
  SETTINGS,
} from "./settings-support";

/**
 * شراء يلا ستارت من النموذج إلى صفحة الحالة بعد الدفع (القرار 177)، بمزوّد الاختبار: وصفحتاها القانونيتان
 * غير منشورتين، ثم منشورتين من اللوحة. مشروع أخير: ينشر على نادي الموقع ثم يعيد الإعدادين.
 */
const PRICE_MINOR = 49_900;
const PHONE = { width: 390, height: 844 };
const PAGES = ["legal.yallaTerms", "legal.yallaReturns"] as const;
const SHA_256 = /^[0-9a-f]{64}$/u;
let db: Db;
let clubId = "";
let program: Awaited<ReturnType<typeof createApprovedDigitalProgram>>["program"];

test.describe.configure({ mode: "serial" });

async function signInManager(page: Page): Promise<void> {
  await signIn(page, await newStaff(db, { id: clubId }, { role: "manager", withTotp: true }));
}

test.beforeAll(async () => {
  db = testDb();
  clubId = (await oldestClubId(db)) ?? "";
  ({ program } = await createApprovedDigitalProgram(db, clubId, PRICE_MINOR, demoProgram));
});

test.afterAll(async ({ browser }) => {
  test.setTimeout(120_000);
  await db.product.update({ where: { id: program.productId }, data: { status: "archived" } });
  const page = await browser.newPage();
  await signInManager(page);
  for (const id of PAGES) {
    await openSetting(page, id);
    if ((await page.getByRole("button", { name: SETTINGS.form.revert }).count()) > 0) {
      await revertSetting(page, id);
    }
  }
  await page.goto("/admin/content/publish");
  if ((await page.getByRole("button", { name: TEXT.content.publish.submit }).count()) > 0) {
    await publish(page);
  }
  await page.close();
  await db.$disconnect();
});

/** مشترٍ على هاتف بلا جلسة، في نموذج الشراء على خادم الدفع. */
async function openForm(browser: Browser, adminUrl = ""): Promise<Page> {
  const url = new URL(`/online/program/${program.slug}`, adminUrl);
  url.port = String(Number(url.port) - ADMIN_PORT_OFFSET + PAYMENTS_PORT_OFFSET);
  const context = await browser.newContext({
    viewport: PHONE,
    extraHTTPHeaders: { "x-forwarded-for": randomIp() },
  });
  const page = await context.newPage();
  await page.goto(url.toString());
  await expectNoOverflow(page, "نموذج شراء يلا ستارت");
  return page;
}

const agreement = (page: Page) => page.getByRole("checkbox", { name: "أوافق على شروط البرنامج" });
const submit = (page: Page) => page.getByRole("button", { name: t.buy }).click();

async function fillForm(page: Page) {
  const buyer = {
    name: "مشترٍ من المتصفح",
    email: `online-${randomUUID()}@example.test`,
    mobile: randomMobile(),
  };
  await page.getByLabel(t.name, { exact: true }).fill(buyer.name);
  await page.getByLabel(t.email, { exact: true }).fill(buyer.email);
  await page.getByLabel(t.mobile, { exact: true }).fill(buyer.mobile);
  await page.getByLabel(t.age).check();
  await expect(agreement(page)).not.toBeChecked();
  return buyer;
}

const orderOf = (email: string) => db.order.findFirst({ where: { digitalEnrollment: { email } } });

/** من صفحة الدفع: مزوّد الاختبار، ثم صفحة الحالة بما تعد به، والطلب مدفوع في القاعدة. */
async function payAndCheckStatus(page: Page, email: string) {
  await expect(page).toHaveURL(/\/online\/payment$/);
  await page.getByRole("button", { name: t.goProvider }).click();
  await expect(page).toHaveURL(DEMO_URL);
  expect((await orderOf(email))?.status).toBe("pending_payment");
  await page.getByRole("button", { name: "دفع ناجح" }).click();
  await expect(page).toHaveURL(/\/online\/status$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(t.accepted);
  const order = await orderOf(email);
  expect(order?.status).toBe("fulfilled");
  await expect(page.getByText(order?.reference ?? "لا طلب", { exact: true })).toBeVisible();
  // المبلغ المدفوع بأي أرقام كُتب
  expect(toAsciiDigits(await page.getByRole("main").innerText())).toContain("499");
  await expect(page.getByRole("button", { name: t.enter })).toBeVisible();
  await expect(page.getByRole("button", { name: t.goProvider })).toHaveCount(0);
  await expectNoOverflow(page, "/online/status");
  return order;
}

async function publishLegalPages(page: Page): Promise<void> {
  await signInManager(page);
  for (const id of PAGES) {
    await openSetting(page, id);
    await page.getByRole("button", { name: SETTINGS.form.add }).click();
    await field(page, "sections.0.heading.ar").fill("قسم اختبار");
    await field(page, "sections.0.body.ar").fill("نص اختبار لا قيمة قانونية له.");
    await field(page, "updatedOn").fill(clubDay(0));
    await field(page, "reviewed").check();
    await field(page, "published").check();
    await saveSetting(page);
  }
  await publish(page);
}

test("والصفحتان غير منشورتين: الشراء يكتمل بلا رابط إليهما ولا قبول مسجَّل لهما", async ({
  browser,
  baseURL,
}) => {
  const page = await openForm(browser, baseURL);
  const { email } = await fillForm(page);
  await expect(page.locator('a[href="/online/terms"], a[href="/online/returns"]')).toHaveCount(0);
  await agreement(page).check();
  await submit(page);
  expect(await payAndCheckStatus(page, email)).toMatchObject({
    termsVersion: null,
    returnsVersion: null,
    termsAcceptedAt: null,
  });
  await page.context().close();
});

test("والصفحتان منشورتان: بلا موافقة يُرفض ويبقى ما كُتب، وبها يكتمل ويُسجَّل القبول", async ({
  page: admin,
  browser,
  baseURL,
}) => {
  test.setTimeout(120_000);
  await publishLegalPages(admin);
  const page = await openForm(browser, baseURL);
  const buyer = await fillForm(page);
  const form = page.locator("form.mo-form");
  for (const name of ["terms", "returns"] as const) {
    await expect(form.getByRole("link", { name: onlineLegal[name].title })).toHaveAttribute(
      "href",
      `/online/${name}`,
    );
    // من خادم الدفع لا من عنوان المشروع (اللوحة)
    const url = new URL(`/online/${name}`, page.url()).toString();
    expect((await page.request.get(url)).status()).toBe(200);
  }

  // المتصفح يمنع الإرسال أولًا؛ وبلا فحصه يرفض الخادم نفسه
  await submit(page);
  await expect(agreement(page)).toBeFocused();
  await form.evaluate((node) => {
    node.setAttribute("novalidate", "");
  });
  await submit(page);
  await expect(form.getByRole("alert")).toHaveText(onlineLegal.required);
  await expect(page.getByLabel(t.name, { exact: true })).toHaveValue(buyer.name);
  await expect(page.getByLabel(t.email, { exact: true })).toHaveValue(buyer.email);
  await expect(page.getByLabel(t.mobile, { exact: true })).toHaveValue(buyer.mobile);
  await expect(page.getByLabel(t.age)).toBeChecked();
  await expect(agreement(page)).not.toBeChecked();
  expect(await orderOf(buyer.email)).toBeNull();

  const shown = {
    termsVersion: await form.locator('input[name="legalTerms"]').inputValue(),
    returnsVersion: await form.locator('input[name="legalReturns"]').inputValue(),
  };
  expect(shown.termsVersion).toMatch(SHA_256);
  await agreement(page).check();
  await submit(page);
  const order = await payAndCheckStatus(page, buyer.email);
  expect(order).toMatchObject(shown);
  expect(order?.termsAcceptedAt).toEqual(order?.createdAt);
  await page.context().close();
});

/** جلسة أثبتت البريد، كما يكتبها فتح الرابط (يختبره `portal-emailproof.spec.ts`). */
async function openAccount(page: Page, orderId: string): Promise<void> {
  const token = randomBytes(32).toString("base64url");
  const digest = createHash("sha256").update(`session:v2:${token}`).digest("hex");
  const expiresAt = new Date(Date.now() + 3_600_000);
  await db.digitalAuthProof.create({
    data: { orderId, digest, purpose: "session", expiresAt, consumedAt: new Date() },
  });
  const { origin } = new URL(page.url());
  await page.context().addCookies([{ name: "masar_online_session", value: token, url: origin }]);
}

const longDate = (date: Date) =>
  new Intl.DateTimeFormat("ar-SA-u-ca-gregory", {
    dateStyle: "long",
    timeZone: "Asia/Riyadh",
  }).format(date);

test("التجديد من الحساب: النهاية الجديدة معروضة قبل الدفع، وهي المكتوبة بعده", async ({
  browser,
  baseURL,
}) => {
  const page = await openForm(browser, baseURL);
  const notice = page.getByTestId("period-notice");
  await expect(notice).toContainText(periodText.unsigned);
  const { email } = await fillForm(page);
  await agreement(page).check();
  await submit(page);
  const first = await payAndCheckStatus(page, email);
  const account = { where: { orderId: first?.id ?? "" }, include: { offer: true } } as const;
  const before = await db.digitalEnrollment.findUniqueOrThrow(account);
  const accessMs = before.offer.accessDays * 86_400_000;
  const end = new Date((before.expiresAt?.getTime() ?? 0) + accessMs);
  await openAccount(page, before.orderId);

  await page.goto(new URL(`/online/program/${program.slug}`, page.url()).toString());
  await expect(page.getByLabel(t.email, { exact: true })).toHaveValue(email);
  await expect(notice).toContainText(longDate(end));
  await expect(notice).toContainText(email);
  await expectNoOverflow(page, "نموذج التجديد");
  await page.getByLabel(t.name, { exact: true }).fill("مشترٍ من المتصفح");
  await page.getByLabel(t.mobile, { exact: true }).fill(randomMobile());
  await page.getByLabel(t.age).check();
  await agreement(page).check();
  await submit(page);
  await expect(page).toHaveURL(/\/online\/payment$/);
  await expect(notice).toContainText(longDate(end));
  await page.getByRole("button", { name: t.goProvider }).click();
  await page.getByRole("button", { name: "دفع ناجح" }).click();
  await expect(page).toHaveURL(/\/online\/status$/);
  await expect(notice).toContainText(longDate(end));
  await page.getByRole("button", { name: periodText.linkedEnter }).click();
  await expect(page).toHaveURL(/\/online\/account$/);
  expect((await db.digitalEnrollment.findUniqueOrThrow(account)).expiresAt).toEqual(end);
  await page.context().close();
});
