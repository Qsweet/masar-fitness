import { oldestClubId, type Db } from "@masar/db";
import { expect, test, type BrowserContext } from "@playwright/test";
import { consentAr } from "../src/i18n/dictionaries/consent-ar";
import { newStaff, signIn, TEXT } from "./admin-support";
import { testDb } from "./payments-support";
import { banner, enable, recordThirdParty, SIZES } from "./tracking-support";

/**
 * خصوصية التأهيل على نادي الموقع العام (القرار 182): وسم محمَّل يراقب التنقل لا يرى عنوان صفحة التأهيل. مشروع أخير
 * وحده: يفعّل GA4 وميتا بمعرّفات اختبار ثم يطفئهما، ولا يخرج طلب إلى طرف ثالث.
 */
const GA4_ID = "G-E2ETEST02";
const META_PIXEL = "100000000000043";
/** ذاكرة إعداد القياس في الخادم 30 ثانية. */
const CONFIG_CACHE = { timeout: 40_000, intervals: [2_000] };

// التجهيز يحفظ إعداد النادي نفسه: عاملان معًا يتعارضان
test.describe.configure({ mode: "serial" });

let db: Db;
let siteClub: string;

test.beforeAll(async ({ browser }) => {
  db = testDb();
  siteClub = (await oldestClubId(db)) ?? "";
  const context = await browser.newContext();
  const admin = await context.newPage();
  await signIn(admin, await newStaff(db, { id: siteClub }, { withTotp: true }));
  await enable(admin, "ga4", TEXT.integrations.form.fields.measurementId.label, GA4_ID);
  await enable(admin, "meta", TEXT.integrations.form.fields.pixelId.label, META_PIXEL);
  await expect
    .poll(
      async () => (await admin.goto("/"))?.headers()["content-security-policy"] ?? "",
      CONFIG_CACHE,
    )
    .toContain("facebook");
  await context.close();
});

test.afterAll(async () => {
  await db.$executeRaw`UPDATE tracking_integrations SET enabled = false WHERE club_id = ${siteClub}::uuid`;
  await db.$disconnect();
});

/** ما يراه وسم يراقب التنقل، من كل صفحة حُمّلت: يُجمع خارج الصفحة فيبقى بعد تحميل كامل. */
async function watchHistory(context: BrowserContext): Promise<string[]> {
  const seen: string[] = [];
  await context.exposeFunction("__reportUrl", (url: string) => void seen.push(url));
  await context.addInitScript(() => {
    const report = (window as unknown as { __reportUrl: (url: string) => void }).__reportUrl;
    for (const name of ["pushState", "replaceState"] as const) {
      const original = window.history[name].bind(window.history);
      window.history[name] = (state, unused, url) => {
        original(state, unused, url);
        // بلا وسم في المستند لا أحد يراقب: Next يكتب عنوان الصفحة نفسها عند تشغيلها
        if (document.querySelector('script[src*="gtag/js"], script[src*="fbevents"]') !== null) {
          report(window.location.pathname);
        }
      };
    }
  });
  return seen;
}

const isTagRequest = (url: string) => /gtag\/js|fbevents|uwt\.js|oaiq/.test(url);

test("التأهيل: رابطه من صفحة فيها وسوم تحميل كامل بلا وسوم، ولا يظهر عنوانه لمن يراقب التنقل", async ({
  browser,
}) => {
  for (const viewport of SIZES) {
    const context = await browser.newContext({ viewport });
    const requests = await recordThirdParty(context);
    const history = await watchHistory(context);
    const page = await context.newPage();
    // الوسمان معًا قبل النقر: طلب متأخر من الصفحة الأولى لا يُحسب على صفحة التأهيل
    const openTagged = async () => {
      requests.length = 0;
      await page.goto("/");
      for (const tag of ["gtag/js", "fbevents"]) {
        await expect.poll(() => requests.some((url) => url.includes(tag))).toBe(true);
      }
      requests.length = 0;
    };
    await page.goto("/");
    await banner(page).getByRole("button", { name: consentAr.acceptAll }).click();
    await expect(banner(page)).toHaveCount(0);

    const rehab = page.locator('main a[href="/programs/rehab"]').first();
    for (const open of [() => rehab.click(), () => rehab.press("Enter")]) {
      await openTagged();
      await Promise.all([page.waitForEvent("load"), open()]);
      await expect(page).toHaveURL(/\/programs\/rehab$/);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      expect(await page.evaluate(() => document.referrer)).not.toContain("rehab");
      expect(requests.filter((url) => isTagRequest(url) || url.includes("rehab"))).toEqual([]);
      expect(history).not.toContain("/programs/rehab");
    }

    // نقرة بمفتاح تفتح نافذة ثانية والأولى مكانها، والرابط العام تنقل داخلي كما كان
    await openTagged();
    const [popup] = await Promise.all([
      context.waitForEvent("page"),
      rehab.click({ modifiers: ["ControlOrMeta"] }),
    ]);
    await expect(popup).toHaveURL(/\/programs\/rehab$/);
    await expect(page).toHaveURL(/\/$/);
    await popup.close();
    await page.evaluate(() => void Object.assign(window, { __sameDocument: true }));
    await page.locator('main a[href="/programs/adult-swimming"]').first().click();
    await expect(page).toHaveURL(/\/programs\/adult-swimming$/);
    expect(await page.evaluate(() => "__sameDocument" in window)).toBe(true);
    expect(history).toContain("/programs/adult-swimming");
    await context.close();
  }
});

test("من هبط على التأهيل: الرابط العام بعده صفحة كاملة، فيُسأل عن الموافقة ويُقاس", async ({
  browser,
}) => {
  const context = await browser.newContext();
  const requests = await recordThirdParty(context);
  const page = await context.newPage();
  const leave = async () => {
    await page.goto("/programs/rehab");
    await expect(banner(page)).toHaveCount(0);
    await page.locator('a[href="/memberships"]:visible').first().click();
    await expect(page).toHaveURL(/\/memberships$/);
  };
  await leave();
  expect(requests.filter(isTagRequest)).toEqual([]);
  await banner(page).getByRole("button", { name: consentAr.acceptAll }).click();
  await expect(banner(page)).toHaveCount(0);
  await expect.poll(() => requests.some((url) => url.includes("fbevents"))).toBe(true);

  requests.length = 0;
  await leave();
  await expect.poll(() => requests.some((url) => url.includes("fbevents"))).toBe(true);
  expect(requests.filter((url) => url.includes("rehab"))).toEqual([]);
  await context.close();
});
