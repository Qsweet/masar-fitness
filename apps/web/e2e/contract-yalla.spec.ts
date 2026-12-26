import type { Db } from "@masar/db";
import { createApprovedDigitalProgram } from "@masar/db/test-support";
import { expect, test, type Page } from "@playwright/test";
import { demoProgram } from "../src/features/online/demo-program";
import { contractAr } from "../src/i18n/dictionaries/contract-ar";
import { online } from "../src/i18n/dictionaries/online-ar";
import { legalPage, publishLegalPages, type LegalAuthor } from "../src/test/legal-publisher";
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
import { randomIp, randomMobile, testDb } from "./payments-support";

/** عقد يلا ستارت (القرار 183) مستقل عن عقد النادي: بمزوّد الاختبار، وينشر على نادي الموقع ثم يخفي. الترتيب مقصود. */
const YALLA_TEXT = "بند اختبار ليلا ستارت لا قيمة قانونية له.";
const PRICE_MINOR = 49_900;
const { errors, copy, titles } = contractAr;

let db: Db;
let author: LegalAuthor;
let program: Awaited<ReturnType<typeof createApprovedDigitalProgram>>["program"];

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  db = testDb();
  author = await contractAuthor(db);
  ({ program } = await createApprovedDigitalProgram(db, author.clubId, PRICE_MINOR, demoProgram));
  await publishLegalPages(author, { "legal.contract": legalPage(CLUB_TEXT) });
});

test.afterAll(async () => {
  await hideContracts(author);
  await db.product.update({ where: { id: program.productId }, data: { status: "archived" } });
  await db.$disconnect();
});

test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-forwarded-for": randomIp() });
});

async function fillYalla(page: Page): Promise<void> {
  await page.getByLabel(online.name, { exact: true }).fill("مشترية من المتصفح");
  await page.getByLabel(online.email, { exact: true }).fill(`c${randomMobile()}@example.test`);
  await page.getByLabel(online.mobile, { exact: true }).fill(randomMobile());
  await page.getByLabel(online.age).check();
  await page.getByRole("checkbox", { name: "أوافق على شروط البرنامج" }).check();
}

test("يلا ستارت: عقد النادي المنشور لا يظهر فيها ولا يُطلب", async ({ page }) => {
  await page.goto(`/online/program/${program.slug}`);
  await expect(contractText(page)).toHaveCount(0);
  await fillYalla(page);
  await page.getByRole("button", { name: online.buy }).click();
  await expect(page).toHaveURL(/\/online\/payment$/u);
  await expect(page.getByRole("button", { name: online.goProvider })).toBeVisible();
  await expect(page.getByRole("link", { name: copy.open })).toHaveCount(0);
});

for (const size of SIZES) {
  const at = String(size.width);

  test(`${at}: يلا ستارت بعقدها: الخادم يرفض بلا توقيع، والنسخة لمشتريها وحده`, async ({
    page,
    browser,
  }) => {
    await page.setViewportSize(size);
    await publishLegalPages(author, { "legal.yallaContract": legalPage(YALLA_TEXT) });
    await page.goto(`/online/program/${program.slug}`);
    await expect(contractText(page)).toContainText(YALLA_TEXT);
    await expect(contractText(page)).not.toContainText(CLUB_TEXT);
    await expectClean(page, `contract-yalla-${at}`);
    await consent(page).check();
    const next = `${YALLA_TEXT} نسخة ${at}.`;
    await publishLegalPages(author, { "legal.yallaContract": legalPage(next) });
    // إعادة رسم من الخادم بلا إعادة تحميل: موافقة النص السابق لا تبقى
    await page.evaluate(() => {
      (window as unknown as { next: { router: { refresh: () => void } } }).next.router.refresh();
    });
    await expect(contractText(page)).toContainText(next);
    await expect(consent(page)).not.toBeChecked();
    await fillYalla(page);
    // تخطي فحص المتصفح: الحكم للخادم
    await page.locator("form.mo-form").evaluate((node) => {
      node.setAttribute("novalidate", "");
    });
    await page.getByRole("button", { name: online.buy }).click();
    await expect(page.locator("#online-signature-problem")).toHaveText(
      errors["contract.signature_required"],
    );
    await expect(signature(page)).toBeFocused();
    await sign(page);
    await page.getByRole("checkbox", { name: "أوافق على شروط البرنامج" }).check();
    await page.getByRole("button", { name: online.buy }).click();
    await expect(page).toHaveURL(/\/online\/payment$/u);
    await page.getByRole("link", { name: copy.open }).click();
    const signed = page.getByTestId("signed-contract");
    await expect(signed).toContainText(YALLA_TEXT);
    await expect(signed).toContainText(SIGNATURE);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(titles.yalla);
    await expectClean(page, `contract-yalla-copy-${at}`);
    const { orderId } = await db.orderContract.findFirstOrThrow({
      where: { brand: "yalla" },
      orderBy: { signedAt: "desc" },
    });
    const own = new URL(`/online/signed-contract?order=${orderId}`, page.url()).toString();
    const other = await stranger(browser, own);
    await expect(other.page).toHaveURL(/\/online\/sign-in$/u);
    await other.close();
    // وصاحب شراء آخر لا يفتح طلب غيره برقمه
    const foreign = await db.orderContract.findFirst({ where: { orderId: { not: orderId } } });
    if (foreign !== null) {
      await page.goto(own.replace(orderId, foreign.orderId));
      await expect(page.getByTestId("signed-contract")).toHaveCount(0);
      await expect(page.getByText(SIGNATURE)).toHaveCount(0);
    }
  });
}
