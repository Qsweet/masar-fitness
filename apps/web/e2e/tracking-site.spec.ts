import { oldestClubId, type Db } from "@masar/db";
import { ATTRIBUTION_COOKIE, CONSENT_COOKIE } from "@masar/domain";
import { expect, test } from "@playwright/test";
import { consentAr } from "../src/i18n/dictionaries/consent-ar";
import { privacyAr } from "../src/i18n/dictionaries/privacy-ar";
import { newStaff, signIn, TEXT } from "./admin-support";
import { testDb } from "./payments-support";
import {
  banner,
  cookieValue,
  enable,
  pageViews,
  recordThirdParty,
  SIZES,
  FAKE_OAIQ_SDK,
} from "./tracking-support";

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
const SHOTS_DIR = "screens/tracking";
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

/** أقصى ارتفاع لشريط الموافقة المطوي (الوثيقة 3.1). */
const MAX_BANNER_HEIGHT = 140;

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

test("القادم من إعلان جوجل ووافق في صفحة ثانية: يبقى معرّف إعلانه، وصفحة دخوله تسبق في GA4", async ({
  browser,
}) => {
  const context = await browser.newContext();
  const requests = await recordThirdParty(context);
  const page = await context.newPage();
  await page.goto("/?gclid=e2e-click-1&utm_source=google&utm_campaign=e2e");
  await expect(banner(page)).toBeVisible();
  const landing = page.url();
  await page.locator('a[href="/memberships"]:visible').first().click();
  await page.waitForURL("**/memberships");
  const attribution = () => cookieValue(context, ATTRIBUTION_COOKIE);
  expect(await attribution()).not.toContain("e2e-click-1");
  expect(requests).toEqual([]);

  await banner(page).getByRole("button", { name: consentAr.acceptAll }).click();
  await expect.poll(attribution).toContain("e2e-click-1");
  expect(await pageViews(page)).toEqual([landing, "current"]);
  await context.close();
});

test("نقرة واتساب: قبل الموافقة لا شيء، وبعدها حدث واحد لكل منصة بلا نص الرسالة", async ({
  browser,
}) => {
  const context = await browser.newContext();
  const requests = await recordThirdParty(context);
  const page = await context.newPage();
  await page.goto("/");
  // النقرة تُقاس ولا تغادر الصفحة، فيُقرأ ما وصل الطوابير
  await page.evaluate(() => {
    document.addEventListener("click", (event) => {
      if (event.target instanceof Element && event.target.closest('a[href^="https://wa.me/"]')) {
        event.preventDefault();
      }
    });
  });
  const chat = page.locator('footer a[href^="https://wa.me/"]').first();
  await banner(page).getByRole("button", { name: consentAr.rejectAll }).click();
  await chat.click();
  expect(requests).toEqual([]);

  await page.goto("/memberships");
  await page.getByRole("button", { name: consentAr.settingsLink }).click();
  await banner(page).getByRole("button", { name: consentAr.acceptAll }).click();
  await expect.poll(() => requests.some((url) => url.includes("fbevents.js"))).toBe(true);
  const sent = () =>
    page.evaluate(() => {
      const plain = (list: unknown) => JSON.parse(JSON.stringify(list)) as unknown[][];
      const layer = ((window as unknown as { dataLayer?: ArrayLike<unknown>[] }).dataLayer ?? [])
        .filter((entry) => typeof entry.length === "number")
        .map((entry) => Array.from(entry));
      return {
        meta: plain(window.fbq?.queue ?? []).filter((entry) => entry[1] === "Contact"),
        google: plain(layer).filter((entry) => entry[1] === "whatsapp_click"),
      };
    });
  expect(await sent()).toEqual({ meta: [], google: [] });
  await page.evaluate(() => {
    document.addEventListener("click", (event) => {
      event.preventDefault();
    });
  });
  await chat.click();
  const { meta, google } = await sent();
  expect(meta).toHaveLength(1);
  expect(google).toEqual([["event", "whatsapp_click", { items: [], interest: "membership" }]]);
  expect(JSON.stringify(meta)).not.toContain("wa.me");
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

test("صفحة الخصوصية من القاموس", async ({ page }) => {
  await page.goto("/privacy");
  await expect(page.getByRole("heading", { level: 1, name: privacyAr.title })).toBeVisible();
  expect(await page.locator("main bdi").allTextContents()).toEqual([...privacyAr.providers]);
  for (const section of privacyAr.sections) {
    await expect(page.getByRole("heading", { level: 2, name: section.heading })).toBeVisible();
  }
});
