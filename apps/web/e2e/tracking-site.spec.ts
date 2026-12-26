import { oldestClubId, type Db } from "@masar/db";
import { CONSENT_COOKIE } from "@masar/domain";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { consentAr } from "../src/i18n/dictionaries/consent-ar";
import { privacyAr } from "../src/i18n/dictionaries/privacy-ar";
import { newStaff, signIn, TEXT } from "./admin-support";
import { testDb } from "./payments-support";

/**
 * الموافقة والوسوم على نادي الموقع العام (ADMIN_A5_TRACKING §3، §10). مشروع أخير: يفعّل GA4 وميتا
 * بمعرّفات اختبار من اللوحة ثم يطفئهما. المتصفح يحجب كل مضيف طرف ثالث ويسجّل طلباته، فلا يخرج شيء.
 */
const GA4_ID = "G-E2ETEST01";
const META_PIXEL = "100000000000042";
const X_PIXEL = "e2ex1";
const X_PURCHASE = "tw-e2ex1-buy01";
const OPENAI_PIXEL = "e2e1345349876";
const OPENAI_SDK = "https://bzrcdn.openai.com/sdk/oaiq.min.js";
/** يستبدل `oaiq` ويفرّغ طابور الشيفرة الأساسية مرة واحدة، كما يفعل السكربت الحقيقي. */
const FAKE_OAIQ_SDK = [
  "(function(){var old=window.oaiq;var got=window.__oaiqReceived=[];",
  "window.oaiq=function(){got.push(Array.prototype.slice.call(arguments));};",
  "var q=(old&&old.q)||[];for(var i=0;i<q.length;i++){got.push(Array.prototype.slice.call(q[i]));}})();",
].join("");
const SHOTS_DIR = "screens/tracking";
const SIZES = [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
] as const;

let db: Db;
let siteClub: string;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  db = testDb();
  const id = await oldestClubId(db);
  if (id === null) {
    throw new Error("لا نادي للموقع: شغّل البيانات التجريبية");
  }
  siteClub = id;
});

test.afterAll(async () => {
  await db.$executeRaw`UPDATE tracking_integrations SET enabled = false WHERE club_id = ${siteClub}::uuid`;
  await db.$disconnect();
});

/** كل طلب لغير الخادم المحلي يُسجَّل ويُرد عليه فارغًا: لا شبكة حقيقية. */
async function recordThirdParty(context: BrowserContext): Promise<string[]> {
  const requests: string[] = [];
  await context.route(/^https?:\/\/(?!127\.0\.0\.1)/, async (route) => {
    requests.push(route.request().url());
    await route.fulfill({ status: 200, contentType: "application/javascript", body: "" });
  });
  return requests;
}

async function enable(page: Page, provider: "ga4" | "meta", field: string, value: string) {
  await page.goto(`/admin/integrations/${provider}`);
  await page.getByLabel(TEXT.integrations.form.enabled, { exact: true }).check();
  await page.getByLabel(field).fill(value);
  await page.getByRole("button", { name: TEXT.integrations.form.submit }).click();
  await expect(page.getByText(TEXT.notices.tracking_saved)).toBeVisible();
}

/** أقصى ارتفاع لشريط الموافقة المطوي (الوثيقة 3.1). */
const MAX_BANNER_HEIGHT = 140;

function banner(page: Page) {
  return page.getByTestId("consent-banner");
}

test("بلا منصة مفعّلة: لا شريط ولا رابط إعدادات ولا CSP موسَّعة", async ({ page }) => {
  await db.$executeRaw`UPDATE tracking_integrations SET enabled = false WHERE club_id = ${siteClub}::uuid`;
  const requests = await recordThirdParty(page.context());
  // ذاكرة الإعداد في الخادم 30 ثانية: ما بقي من تشغيل سابق على خادم مُعاد استعماله ينقضي خلالها
  await expect
    .poll(async () => (await page.goto("/"))?.headers()["content-security-policy"] ?? "facebook", {
      timeout: 40_000,
      intervals: [2_000],
    })
    .not.toContain("facebook");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(banner(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: consentAr.settingsLink })).toHaveCount(0);
  await expect(page.getByRole("link", { name: consentAr.privacyLink })).toBeVisible();
  expect(requests).toEqual([]);
});

test("المالك يفعّل GA4 وميتا، والزائر يرى الشريط ولا يُحمَّل شيء قبل موافقته", async ({
  browser,
}) => {
  const adminContext = await browser.newContext();
  const admin = await adminContext.newPage();
  await signIn(admin, await newStaff(db, { id: siteClub }, { withTotp: true }));
  await enable(admin, "ga4", TEXT.integrations.form.fields.measurementId.label, GA4_ID);
  await enable(admin, "meta", TEXT.integrations.form.fields.pixelId.label, META_PIXEL);
  await adminContext.close();

  for (const size of SIZES) {
    for (const colorScheme of ["light", "dark"] as const) {
      const context = await browser.newContext({ viewport: size, colorScheme });
      const requests = await recordThirdParty(context);
      const page = await context.newPage();
      const response = await page.goto("/");
      const csp = response?.headers()["content-security-policy"] ?? "";
      expect(csp).toContain("https://www.facebook.com");
      expect(csp).toContain("https://*.google-analytics.com");
      expect(csp).not.toContain("snapchat");
      await expect(banner(page)).toBeVisible();
      // الأسماء اللاتينية معزولة الاتجاه بفاصل لغة الصفحة (لا «Metag Google»)
      expect(await banner(page).locator("bdi").allTextContents()).toEqual(["Google", "Meta"]);
      await expect(banner(page)).toContainText("Google، Meta");
      // القرار 175: لا يغطي الشريط زر الشراء، والرفض بشكل القبول وعرضه
      const height = await banner(page).evaluate((node) => node.getBoundingClientRect().height);
      expect(height).toBeLessThanOrEqual(MAX_BANNER_HEIGHT);
      const [accept, reject] = await Promise.all(
        [consentAr.acceptAll, consentAr.rejectAll].map((name) =>
          banner(page)
            .getByRole("button", { name })
            .evaluate((node) => {
              const { width, height: tall } = node.getBoundingClientRect();
              const { backgroundColor, color, fontSize } = getComputedStyle(node);
              return { width: Math.round(width), tall, backgroundColor, color, fontSize };
            }),
        ),
      );
      expect(reject).toEqual(accept);
      await page.screenshot({
        path: `${SHOTS_DIR}/consent-${colorScheme}-${String(size.width)}.png`,
      });
      await banner(page).getByRole("button", { name: consentAr.customize }).click();
      await page.screenshot({
        path: `${SHOTS_DIR}/consent-custom-${colorScheme}-${String(size.width)}.png`,
      });
      expect(requests).toEqual([]);
      await context.close();
    }
  }
});

test("الرفض بنقرة، ثم السحب والتعديل من التذييل: كل فئة تحمّل وسمها وحده", async ({ browser }) => {
  const context = await browser.newContext();
  const requests = await recordThirdParty(context);
  const page = await context.newPage();
  await page.goto("/");
  await banner(page).getByRole("button", { name: consentAr.rejectAll }).click();
  await expect(banner(page)).toHaveCount(0);
  const cookie = (await context.cookies()).find((item) => item.name === CONSENT_COOKIE);
  expect(cookie?.value).toMatch(/^v1\.a0\.m0\.\d+$/);
  await page.reload();
  await expect(banner(page)).toHaveCount(0);
  expect(requests).toEqual([]);

  await page.getByRole("button", { name: consentAr.settingsLink }).click();
  await expect(banner(page)).toBeVisible();
  await banner(page).getByLabel(consentAr.categories.analytics.label).check();
  await banner(page).getByRole("button", { name: consentAr.save }).click();
  await expect.poll(() => requests.some((url) => url.includes(`gtag/js?id=${GA4_ID}`))).toBe(true);
  expect(requests.some((url) => url.includes("facebook"))).toBe(false);

  await page.getByRole("button", { name: consentAr.settingsLink }).click();
  await banner(page).getByRole("button", { name: consentAr.acceptAll }).click();
  await expect
    .poll(() => requests.some((url) => url.includes("connect.facebook.net/en_US/fbevents.js")))
    .toBe(true);
  await context.close();
});

test("X بعد موافقة الإعلانات وحدها: مضيفاته في CSP، وuwt.js بالـnonce، ومزاياه الآلية مطفأة", async ({
  browser,
}) => {
  const adminContext = await browser.newContext();
  const admin = await adminContext.newPage();
  await signIn(admin, await newStaff(db, { id: siteClub }, { withTotp: true }));
  await admin.goto("/admin/integrations/x");
  await admin.getByLabel(TEXT.integrations.form.enabled, { exact: true }).check();
  await admin.getByLabel(TEXT.integrations.form.fields.pixelId.label).fill(X_PIXEL);
  await admin.getByLabel(TEXT.integrations.form.fields.purchaseEventId.label).fill(X_PURCHASE);
  await admin.getByRole("button", { name: TEXT.integrations.form.submit }).click();
  await expect(admin.getByText(TEXT.notices.tracking_saved)).toBeVisible();
  await adminContext.close();

  const context = await browser.newContext();
  const requests = await recordThirdParty(context);
  const page = await context.newPage();
  const csp = (await page.goto("/"))?.headers()["content-security-policy"] ?? "";
  expect(csp).toContain("https://analytics.twitter.com");
  expect(csp).toContain("https://t.co");
  await expect(banner(page).locator("bdi", { hasText: /^X$/ })).toHaveCount(1);
  await banner(page).getByRole("button", { name: consentAr.customize }).click();
  await banner(page).getByLabel(consentAr.categories.analytics.label).check();
  await banner(page).getByRole("button", { name: consentAr.save }).click();
  await expect.poll(() => requests.some((url) => url.includes(`gtag/js?id=${GA4_ID}`))).toBe(true);
  expect(requests.some((url) => url.includes("ads-twitter.com"))).toBe(false);

  await page.getByRole("button", { name: consentAr.settingsLink }).click();
  await banner(page).getByRole("button", { name: consentAr.acceptAll }).click();
  await expect
    .poll(() => requests.some((url) => url === "https://static.ads-twitter.com/uwt.js"))
    .toBe(true);
  const script = page.locator('script[src="https://static.ads-twitter.com/uwt.js"]');
  expect(await script.evaluate((node: HTMLScriptElement) => node.nonce)).not.toBe("");
  const queue = JSON.parse(
    await page.evaluate(() => JSON.stringify(window.twq?.queue ?? [])),
  ) as unknown[];
  // الأوامر الأربعة بترتيبها قبل أول config، فلا يعمل شيء آلي قبل إطفائه
  const firstConfig = queue.findIndex(
    (entry) => JSON.stringify(entry) === JSON.stringify(["config", X_PIXEL]),
  );
  expect(firstConfig).toBe(4);
  expect(queue.slice(0, 4)).toEqual(
    ["autoConfig", "autoAdvancedMatching", "dataLayerTracking", "autoDwellTracking"].map(
      (feature) => ["set", feature, "false", X_PIXEL],
    ),
  );
  await context.close();
});

test("إعلانات ChatGPT بعد موافقة الإعلانات وحدها: مضيفاتها في CSP، وoaiq.min.js بالـnonce، والموافقة قبل init", async ({
  browser,
}) => {
  const adminContext = await browser.newContext();
  const admin = await adminContext.newPage();
  await signIn(admin, await newStaff(db, { id: siteClub }, { withTotp: true }));
  await admin.goto("/admin/integrations/openai");
  await admin.getByLabel(TEXT.integrations.form.enabled, { exact: true }).check();
  await admin.getByLabel(TEXT.integrations.form.fields.pixelId.label).fill(OPENAI_PIXEL);
  await admin.getByLabel(TEXT.integrations.form.aamDisabled).check();
  await admin.getByRole("button", { name: TEXT.integrations.form.submit }).click();
  await expect(admin.getByText(TEXT.notices.tracking_saved)).toBeVisible();
  await adminContext.close();

  const context = await browser.newContext();
  const requests = await recordThirdParty(context);
  // سكربت وهمي يتصرف كالحقيقي (مراجعة القرار 93، H1): يستبدل `oaiq` بدالته ويفرّغ الطابور مرة واحدة،
  // فحدث يُدفع بعدها إلى الطابور القديم لا يصل
  await context.route(OPENAI_SDK, async (route) => {
    requests.push(route.request().url());
    await route.fulfill({
      status: 200,
      contentType: "application/javascript",
      body: FAKE_OAIQ_SDK,
    });
  });
  const page = await context.newPage();
  const csp = (await page.goto("/"))?.headers()["content-security-policy"] ?? "";
  expect(csp).toContain("https://bzr.openai.com");
  expect(csp).toContain("https://bzrcdn.openai.com");
  await expect(banner(page).locator("bdi", { hasText: /^OpenAI$/ })).toHaveCount(1);
  await banner(page).getByRole("button", { name: consentAr.rejectAll }).click();
  await page.reload();
  expect(requests.some((url) => url.includes("openai.com"))).toBe(false);

  await page.getByRole("button", { name: consentAr.settingsLink }).click();
  await banner(page).getByRole("button", { name: consentAr.acceptAll }).click();
  await expect.poll(() => requests.includes(OPENAI_SDK)).toBe(true);
  const script = page.locator(`script[src="${OPENAI_SDK}"]`);
  expect(await script.evaluate((node: HTMLScriptElement) => node.nonce)).not.toBe("");
  const received = () =>
    page.evaluate(
      () => (window as unknown as { __oaiqReceived?: unknown[][] }).__oaiqReceived ?? [],
    );
  await expect.poll(async () => (await received()).length).toBeGreaterThan(0);
  expect((await received()).slice(0, 2)).toEqual([
    ["consent", true],
    ["init", { pixelId: OPENAI_PIXEL }],
  ]);
  const pageViews = async () =>
    (await received()).filter((entry) => entry[0] === "measure" && entry[1] === "page_viewed")
      .length;
  const before = await pageViews();
  // تنقل داخل التطبيق بعد تحميل السكربت: page_viewed يصل دالة السكربت الجديدة
  await page.locator('footer a[href="/memberships"]').first().click();
  await expect(page).toHaveURL(/\/memberships$/);
  await expect.poll(pageViews).toBe(before + 1);
  await context.close();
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
        report(window.location.pathname);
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
    const openTagged = async () => {
      await page.goto("/");
      await expect.poll(() => requests.some(isTagRequest)).toBe(true);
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
    await context.close();
  }
});

test("صفحة الخصوصية من القاموس", async ({ page }) => {
  await page.goto("/privacy");
  await expect(page.getByRole("heading", { level: 1, name: privacyAr.title })).toBeVisible();
  expect(await page.locator("main bdi").allTextContents()).toEqual([...privacyAr.providers]);
  for (const section of privacyAr.sections) {
    await expect(page.getByRole("heading", { level: 2, name: section.heading })).toBeVisible();
  }
});
