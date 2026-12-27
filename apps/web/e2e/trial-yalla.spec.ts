import { existsSync, readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import type { Db } from "@masar/db";
import { createApprovedDigitalProgram } from "@masar/db/test-support";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { demoProgram } from "../src/features/online/demo-program";
import { getAdminDictionary } from "../src/i18n/admin";
import { healthGateText, SEX_ANSWERS } from "../src/i18n/dictionaries/health-screening-ar";
import { online as t } from "../src/i18n/dictionaries/online-ar";
import { trialNotices, trialText } from "../src/i18n/dictionaries/trial-ar";
import { publishLegalPages, type LegalAuthor } from "../src/test/legal-publisher";
import { newStaff, signIn } from "./admin-support";
import { contractAuthor, expectClean, SIZES } from "./contract-support";
import { ADMIN_PORT_OFFSET, PAYMENTS_PORT_OFFSET } from "./online-env";
import { randomIp, testDb } from "./payments-support";
import { mailboxFile } from "./portal-env";
import { answerSurvey, choose, toReview } from "./portal-survey";
import {
  expectNoOverflow,
  field,
  openSetting,
  publish,
  saveSetting,
  shot,
} from "./settings-support";

/**
 * التجربة المجانية (القرار 184) كما يراها الزائر والموظف: مطفأة، ثم يفعّلها المدير من اللوحة، ثم من النموذج إلى نهاية
 * المدة بمقاسين. البريد في صندوق وهمي. البرنامج ثلاثة تمارين والتجربة يومان. الترتيب مقصود.
 */
const PRICE_MINOR = 49_900;
const HOME = "/online/trial";
const TITLE = "جرّب يلا ستارت يومين مجانًا";
const OFF = { enabled: false, days: "3", meals: false };
const PANEL = getAdminDictionary().online.home;

let db: Db;
let author: LegalAuthor;
let program: Awaited<ReturnType<typeof createApprovedDigitalProgram>>["program"];

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  db = testDb();
  author = await contractAuthor(db);
  // الصفحة الأولى تعرض أحدث برنامج موافَق عليه في القاعدة كلها، واختبارات اللوحة تترك برامجها مفعّلة
  await db.product.updateMany({
    where: { kind: "digital_program", status: "active" },
    data: { status: "archived" },
  });
  ({ program } = await createApprovedDigitalProgram(db, author.clubId, PRICE_MINOR, demoProgram));
});

test.afterAll(async () => {
  await publishLegalPages(author, { "yalla.trial": OFF });
  await db.product.update({ where: { id: program.productId }, data: { status: "archived" } });
  await db.$disconnect();
});

test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-forwarded-for": randomIp() });
});

const heading = (page: Page) => page.getByRole("heading", { level: 1 });
const promo = (page: Page) => page.getByRole("link", { name: trialText.promoAction });

/** رابط التجربة من آخر رسالة إلى البريد، بمسار الموقع نفسه. */
function trialLink(page: Page, email: string): string {
  const file = mailboxFile(Number(new URL(page.url()).port));
  if (!existsSync(file)) return "";
  const mails = readFileSync(file, "utf8")
    .split("\n")
    .filter((line) => line !== "")
    .map((line) => JSON.parse(line) as { readonly email: string; readonly html?: string });
  const html = mails.filter((mail) => mail.email === email).at(-1)?.html ?? "";
  return /href="([^"]+\/online\/trial\/open#[\w-]{43})"/u.exec(html)?.[1] ?? "";
}

async function requestTrial(page: Page, email: string): Promise<string> {
  await page.goto(HOME);
  await page.getByLabel(t.email).fill(email);
  await page.getByLabel(t.age).check();
  await page.getByRole("button", { name: trialText.request }).click();
  await expect(page.getByText(trialNotices.sent)).toBeVisible();
  await expect.poll(() => trialLink(page, email)).not.toBe("");
  const { hash } = new URL(trialLink(page, email));
  return `${HOME}/open${hash}`;
}

async function openAdmin(browser: Browser, baseURL: string | undefined): Promise<Page> {
  const url = new URL(baseURL ?? "");
  url.port = String(Number(url.port) - PAYMENTS_PORT_OFFSET + ADMIN_PORT_OFFSET);
  const page = await (await browser.newContext({ baseURL: url.toString() })).newPage();
  await signIn(
    page,
    await newStaff(db, { id: author.clubId }, { role: "manager", withTotp: true }),
  );
  return page;
}

/** البدء والنهاية معًا إلى الماضي: القاعدة تمنع تغيير المدة، فيُنقل الصف بمحفّزه معطلًا. */
async function expire(email: string): Promise<void> {
  await db.$transaction([
    db.$executeRaw`SET LOCAL session_replication_role = replica`,
    db.$executeRaw`UPDATE digital_trials SET started_at = started_at - interval '9 days',
      expires_at = expires_at - interval '9 days' WHERE email = ${email}`,
  ]);
}

test("مطفأة: لا دعوة في الصفحة الأولى، ومساراتها غير موجودة", async ({ page }) => {
  await page.goto("/online");
  await expect(page.locator("#subscribe")).toBeVisible();
  await expect(promo(page)).toHaveCount(0);
  for (const path of [HOME, `${HOME}/open`, `${HOME}/workout`, `${HOME}/survey/start`]) {
    expect((await page.goto(path))?.status(), path).toBe(404);
    await expect(page.getByText(trialText.heading)).toHaveCount(0);
  }
});

test("المدير يفعّلها من اللوحة: مدة خارج الحد مرفوضة، والمنشور يظهر للزائر", async ({
  page,
  browser,
  baseURL,
}) => {
  const admin = await openAdmin(browser, baseURL);
  await openSetting(admin, "yalla.trial");
  await expect(field(admin, "enabled")).not.toBeChecked();
  await field(admin, "enabled").check();
  await field(admin, "days").fill("30");
  await admin.getByRole("button", { name: getAdminDictionary().settings.form.save }).click();
  await expect(admin.getByText("المدة من يوم واحد إلى 7 أيام.").first()).toBeVisible();
  await field(admin, "days").fill("2");
  await field(admin, "meals").check();
  await saveSetting(admin);
  await page.goto("/online");
  await expect(promo(page)).toHaveCount(0); // مسودة لم تُنشر
  await publish(admin);
  await page.goto("/online");
  await promo(page).click();
  await expect(heading(page)).toHaveText(TITLE);
  await admin.close();
});

for (const size of SIZES) {
  const at = String(size.width);

  test(`${at}: من النموذج إلى تمرين مفتوح وبقية مقفلة ثم نهاية المدة`, async ({
    page,
    browser,
    baseURL,
  }) => {
    test.setTimeout(150_000);
    await page.setViewportSize(size);
    const email = `trial-${randomUUID()}@example.test`;
    await page.goto("/online");
    await expect(promo(page)).toBeVisible();
    await expectNoOverflow(page, `trial-landing-${at}`);
    // الدعوة وحدها: في شريط التمارين تحتها ملاحظة وصول سابقة لا تخصها
    const { violations } = await new AxeBuilder({ page })
      .include(".mo-card:has(a[href='/online/trial'])")
      .analyze();
    expect(violations).toEqual([]);
    await promo(page).scrollIntoViewIfNeeded();
    await shot(page, `trial-landing-${at}`, false);
    await page.goto(HOME);
    await expect(page.getByLabel(trialText.offersConsent)).toHaveCount(0);
    await expectClean(page, `trial-form-${at}`);
    const link = await requestTrial(page, email);
    await page.goto(link);
    await expect(heading(page)).toHaveText(trialText.openTitle);
    await expect(page.getByLabel(trialText.offersConsent)).not.toBeChecked();
    await expectClean(page, `trial-open-${at}`);
    expect(await db.digitalTrial.count({ where: { email } })).toBe(0);
    await page.getByRole("button", { name: trialText.open }).click();
    await expect(heading(page)).toHaveText(trialText.heading);
    // قبل السلامة: لا تمرين ولا وجبة
    await expect(page.getByRole("link", { name: trialText.start })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: trialText.meals })).toHaveCount(0);
    await expectClean(page, `trial-incomplete-${at}`);

    await page.getByRole("link", { name: healthGateText.incompleteAction }).click();
    await expect(page).toHaveURL(/\/online\/trial\/survey\/start$/u);
    await expectClean(page, `trial-survey-${at}`);
    await answerSurvey(page);
    await choose(page, "sex", SEX_ANSWERS.male);
    await toReview(page);
    await expect(page).toHaveURL(/\/online\/trial\/survey\/review$/u);
    await page.getByRole("button", { name: t.apply }).click();
    await expect(page.getByText(trialNotices.saved)).toBeVisible();
    await expect(page.getByRole("heading", { name: trialText.meals })).toBeVisible();
    const locked = page.getByRole("listitem").filter({ hasText: "حركة واستشفاء" });
    await expect(locked).toContainText(trialText.lockedState);
    await expect(page.getByRole("link", { name: trialText.plans })).toHaveAttribute(
      "href",
      "/online#subscribe",
    );
    await expectClean(page, `trial-dashboard-${at}`);

    await page.getByRole("link", { name: trialText.start }).click();
    await expectClean(page, `trial-preview-${at}`);
    await page.getByRole("button", { name: "ابدأ تمرين اليوم الآن" }).click();
    await page.getByRole("button", { name: "حفظ الجولة 1 وبدء الراحة" }).click();
    await expect.poll(() => db.digitalTrialSet.count({ where: { trial: { email } } })).toBe(1);
    await expect(page.getByText(/كاميرا/u)).toHaveCount(0);
    await expectClean(page, `trial-workout-${at}`);
    await page.getByRole("button", { name: t.finish }).click();
    await expect(page.getByText(trialNotices.saved)).toBeVisible();
    await expect(page.getByRole("listitem").filter({ hasText: "قوة الجسم" })).toContainText(
      trialText.done,
    );

    await expire(email);
    await page.goto(`${HOME}/workout`);
    await expect(heading(page)).toHaveText(trialText.endedTitle);
    await expect(page.getByRole("link", { name: trialText.start })).toHaveCount(0);
    await expectClean(page, `trial-ended-${at}`);

    const admin = await openAdmin(browser, baseURL);
    await admin.setViewportSize(size);
    await admin.goto("/admin/online");
    const card = admin.locator("section").filter({ hasText: PANEL.trialLabel }).last();
    await expect(card.getByText(PANEL.trial.rate, { exact: true })).toBeVisible();
    await expect(card).not.toContainText(email);
    await expectClean(admin, `trial-panel-${at}`);
    await admin.close();
  });
}

test("الشراء من متصفح التجربة يبدأ ببريدها", async ({ page }) => {
  const email = `trial-${randomUUID()}@example.test`;
  await page.goto(await requestTrial(page, email));
  await page.getByRole("button", { name: trialText.open }).click();
  await expect(heading(page)).toHaveText(trialText.heading);
  await page.goto(`/online/program/${program.slug}`);
  await expect(page.getByLabel(t.email, { exact: true })).toHaveValue(email);
});
