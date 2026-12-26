import { oldestClubId, type Db } from "@masar/db";
import { expect, test, type Page } from "@playwright/test";
import { newStaff, signIn, TEXT } from "./admin-support";
import { testDb } from "./payments-support";
import { allSitemapsXml } from "./quality-support";
import { expectStatsStrip } from "./stats-support";
import {
  clubDay,
  expectNoOverflow,
  field,
  openSetting,
  publish,
  revertSetting,
  saveSetting,
  SETTINGS,
  shot,
  visit,
  whatsappNumbers,
} from "./settings-support";

/**
 * دليل قبول الإعدادات المنظَّمة (ADMIN_A3_CONTENT §5، WP6–WP10) على نادي الموقع العام: التعديل لا يظهر
 * للزائر قبل النشر، ويظهر في المعاينة، ويسري بعد النشر في الصفحة والتذييل والبيانات المنظَّمة معًا. مشروع
 * أخير بعد كل ما يقرأ الموقع، ويعيد كل إعداد إلى افتراضيه وينشر في آخره.
 */
const STAMP = String(Date.now()).slice(-6);
const NEW_WHATSAPP = "966500000001";
const ANNOUNCEMENT = `عرض جديد على الاشتراكات ${STAMP}`;
const TOUCHED = [
  "club.contact",
  "club.hours",
  "club.rating",
  "home.faq",
  "home.sections",
  "site.announcement",
  "legal.terms",
] as const;
let db: Db;

test.describe.configure({ mode: "serial" });

test.beforeAll(() => {
  db = testDb();
});

test.afterAll(async () => {
  await db.$disconnect();
});

async function signInManager(page: Page): Promise<void> {
  const clubId = await oldestClubId(db);
  expect(clubId).not.toBeNull();
  await signIn(page, await newStaff(db, { id: clubId ?? "" }, { role: "manager", withTotp: true }));
}

async function editDraft(page: Page): Promise<void> {
  await openSetting(page, "club.contact");
  await field(page, "whatsapp").fill(`+${NEW_WHATSAPP}`);
  await saveSetting(page);

  await openSetting(page, "home.faq");
  await field(page, "items.0.pending").uncheck();
  await field(page, "items.0.visible").check();
  await saveSetting(page);

  await openSetting(page, "club.hours");
  await page.getByRole("button", { name: SETTINGS.form.add }).click();
  await field(page, "specials.0.name.ar").fill("رمضان");
  await field(page, "specials.0.name.en").fill("Ramadan");
  await field(page, "specials.0.from").fill(clubDay(-1));
  await field(page, "specials.0.to").fill(clubDay(20));
  for (const area of ["gym", "pool"]) {
    for (const day of ["satThu", "fri"]) {
      await field(page, `specials.0.${area}.${day}.opens`).fill("13:00");
      await field(page, `specials.0.${area}.${day}.closes`).fill("03:00");
    }
  }
  await saveSetting(page);

  await openSetting(page, "club.rating");
  await field(page, "show").check();
  await field(page, "value").fill("4.6");
  await field(page, "count").fill("1900");
  await field(page, "asOf").fill(clubDay(0));
  await saveSetting(page);

  await openSetting(page, "site.announcement");
  await field(page, "enabled").check();
  await field(page, "text.ar").fill(ANNOUNCEMENT);
  await field(page, "text.en").fill(`New membership offer ${STAMP}`);
  await field(page, "linkKind").selectOption("internal");
  await field(page, "linkPath").fill("/memberships");
  await field(page, "linkLabel.ar").fill("شاهد الاشتراكات");
  await field(page, "linkLabel.en").fill("See memberships");
  await saveSetting(page);

  // «فريق التدريب» يُخفى، و«الأسئلة الشائعة» تتقدم على «البرامج»
  await openSetting(page, "home.sections");
  await field(page, "items.8.visible").uncheck();
  for (const position of [11, 10, 9]) {
    await page
      .getByRole("button", { name: `${SETTINGS.form.up}: البند ${String(position)}` })
      .click();
  }
  await expect(field(page, "items.7.id")).toHaveValue("faq");
  await saveSetting(page);
}

test("إعدادات الموقع: المسودة للمعاينة وحدها، وبعد النشر تسري في الصفحات والتذييل والبيانات المنظَّمة", async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000);
  await signInManager(page);
  const origin = new URL(page.url()).origin;
  await editDraft(page);

  // قبل النشر: الزائر يرى الافتراضي
  const before = await visit(browser, origin, "/");
  expect(await whatsappNumbers(before.page)).toEqual(["966553240111"]);
  await expect(before.page.getByTestId("announcement-bar")).toHaveCount(0);
  await expect(before.page.locator("#faq")).toHaveCount(0);
  await expect(before.page.getByTestId("hours-special")).toHaveCount(0);
  await before.close();

  // المعاينة: المسودة كما ستظهر
  await page.goto("/admin/content/settings");
  await page.getByRole("link", { name: SETTINGS.form.previewLink }).click();
  await expect(page.getByTestId("preview-bar")).toBeVisible();
  await expect(page.getByTestId("announcement-bar")).toContainText(ANNOUNCEMENT);
  await expect(page.locator("#faq")).toContainText("هل في النادي مسبح وساونا وجاكوزي؟");
  await page.getByRole("link", { name: TEXT.content.previewBar.exit }).click();

  await publish(page);

  const home = await visit(browser, origin, "/");
  const { page: site } = home;
  expect(await whatsappNumbers(site)).toEqual([NEW_WHATSAPP]);
  const bar = site.getByTestId("announcement-bar");
  await expect(bar).toContainText(ANNOUNCEMENT);
  await expect(bar.getByRole("link", { name: "شاهد الاشتراكات" })).toHaveAttribute(
    "href",
    "/memberships",
  );
  const faq = site.locator("#faq");
  await faq.getByText("هل في النادي مسبح وساونا وجاكوزي؟").click();
  await expect(faq).toContainText("وساونا وغرفة بخار");
  await expect(faq.locator("details")).toHaveCount(1);
  await expect(site.getByTestId("hours-special")).toContainText("أوقات رمضان");
  await expect(site.locator("#hours")).toContainText("1:00 م – 3:00 ص");
  await expect(site.getByTestId("footer-hours")).toContainText("أوقات رمضان");
  await expect(site.getByTestId("rating-badge")).toContainText("4.6");
  await expect(site.getByTestId("rating-badge")).toContainText("من 1,900 مراجعة");
  // سطر التقييم برقمَي الإعداد المنشور لا برقمين مكتوبين في الكود (القرار 165)
  await expect(site.getByTestId("rating-line")).toContainText("4.6 في جوجل · عدد التقييمات 1,900");
  await expect(site.getByRole("region", { name: "النادي بالأرقام" })).toContainText("1,900");
  await expectStatsStrip(browser, origin, {
    ids: ["founded", "rating", "reviews"],
    rating: "4.6",
    reviews: "1,900",
    reviewsTarget: "1900",
  });
  await expect(site.getByRole("heading", { name: "مدربون معتمدون معك من أول يوم" })).toHaveCount(0);
  // الترتيب: الأسئلة قبل البرامج
  const order = await site
    .locator("main section[id]")
    .evaluateAll((nodes) => nodes.map((n) => n.id));
  expect(order.indexOf("faq")).toBeLessThan(order.indexOf("services"));
  expect(order.indexOf("faq")).toBeGreaterThan(order.indexOf("about"));
  await expect(
    site.getByRole("contentinfo").getByRole("link", { name: "الأسئلة الشائعة" }),
  ).toHaveAttribute("href", "/#faq");
  // البيانات المنظَّمة من المصدر نفسه
  const jsonLd = await site.locator('script[type="application/ld+json"]').first().textContent();
  expect(jsonLd).toContain('"FAQPage"');
  expect(jsonLd).toContain("هل في النادي مسبح وساونا وجاكوزي؟");
  expect(jsonLd).toContain(`"validFrom":"${clubDay(-1)}"`);
  expect(jsonLd).not.toContain("aggregateRating");
  await shot(site, "public-home-settings-1440");
  await faq.scrollIntoViewIfNeeded();
  await shot(site, "public-home-faq-1440", false);

  // الإخفاء يبقى بعد إعادة التحميل في الجلسة نفسها
  await bar.getByRole("button", { name: "أخفِ الإعلان" }).click();
  await expect(bar).toHaveCount(0);
  await site.reload();
  await expect(site.getByTestId("announcement-bar")).toHaveCount(0);
  await home.close();

  const plan = await visit(browser, origin, "/memberships/one-year");
  expect(await whatsappNumbers(plan.page)).toEqual([NEW_WHATSAPP]);
  await plan.close();

  const english = await visit(browser, origin, "/en");
  await expect(english.page.getByTestId("announcement-bar")).toContainText("New membership offer");
  await expect(english.page.locator("#faq")).toContainText("Does the club have a pool");
  await expect(english.page.getByTestId("hours-special")).toContainText("Ramadan hours");
  await english.close();

  const mobile = await visit(browser, origin, "/", 390);
  await expect(mobile.page.getByTestId("announcement-bar")).toBeVisible();
  await expectNoOverflow(mobile.page, "الرئيسية 390 بالإعلان والأسئلة");
  await shot(mobile.page, "public-home-settings-390");
  await mobile.close();

  const llms = await page.request.get("/llms.txt");
  expect(await llms.text()).toContain("4870 الطريق الدائري الغربي");
});

test("الصفحة القانونية: 404 حتى تُراجَع وتُنشر، ثم تُفتح وتدخل التذييل والخريطة ووجهة التحويل القديم", async ({
  page,
  browser,
}) => {
  test.setTimeout(180_000);
  await signInManager(page);
  const origin = new URL(page.url()).origin;
  const legacy = encodeURI("/شروط-إستخدام-مسار-الابطال/page-531594692");
  expect((await page.request.get("/terms", { maxRedirects: 0 })).status()).toBe(404);

  await openSetting(page, "legal.terms");
  await field(page, "reviewed").check();
  await field(page, "published").check();
  await field(page, "updatedOn").fill(clubDay(0));
  await saveSetting(page);
  // ومع النشر نفسه يطفئ المالك سطر التقييم (القرار 165)
  await openSetting(page, "club.rating");
  await field(page, "showLine").uncheck();
  await saveSetting(page);

  // المعاينة تعرض المسودة، والزائر ما زال يرى 404
  await page.goto("/admin/content/preview?target=draft&path=/terms");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("الشروط والأحكام");
  await page.getByRole("link", { name: TEXT.content.previewBar.exit }).click();
  const hidden = await visit(browser, origin, "/terms");
  await expect(hidden.page.getByTestId("legal-body")).toHaveCount(0);
  await hidden.close();

  await publish(page);
  for (const path of ["/", "/memberships", "/en"]) {
    const off = await visit(browser, origin, path);
    await expect(off.page.locator("h1")).toBeVisible();
    await expect(off.page.getByTestId("rating-line"), path).toHaveCount(0);
    await expect(off.page.locator("#top p:empty"), path).toHaveCount(0);
    await off.close();
  }
  const terms = await visit(browser, origin, "/terms");
  await expect(terms.page.getByRole("heading", { level: 1 })).toHaveText("الشروط والأحكام");
  await expect(terms.page.getByTestId("legal-body").getByRole("heading", { level: 2 })).toHaveCount(
    11,
  );
  await expect(terms.page.getByTestId("legal-body")).toContainText("الطريق الدائري الغربي");
  await expect(
    terms.page.getByRole("contentinfo").getByRole("link", { name: "الشروط والأحكام" }),
  ).toHaveAttribute("href", "/terms");
  await expectNoOverflow(terms.page, "/terms");
  await shot(terms.page, "public-terms-1440");
  await terms.close();
  const english = await visit(browser, origin, "/en/terms", 390);
  await expect(english.page.getByRole("heading", { level: 1 })).toHaveText("Terms and conditions");
  await expect(english.page.getByTestId("legal-body")).toContainText("Western Ring Road");
  await expectNoOverflow(english.page, "/en/terms 390");
  await shot(english.page, "public-terms-en-390");
  await english.close();

  expect(await allSitemapsXml(page.request)).toContain("/terms</loc>");
  const redirected = await page.request.get(legacy, { maxRedirects: 0 });
  expect(new URL(redirected.headers().location ?? "", origin).pathname).toBe("/terms");
  // سياسة الاسترجاع لم تُنشر: ما زالت 404
  expect((await page.request.get("/returns", { maxRedirects: 0 })).status()).toBe(404);
});

test("إعادة كل إعداد إلى افتراضيه: الموقع كما كان", async ({ page, browser }) => {
  test.setTimeout(180_000);
  await signInManager(page);
  const origin = new URL(page.url()).origin;
  for (const id of TOUCHED) {
    await revertSetting(page, id);
  }
  await publish(page);
  const home = await visit(browser, origin, "/");
  expect(await whatsappNumbers(home.page)).toEqual(["966553240111"]);
  await expect(home.page.getByTestId("announcement-bar")).toHaveCount(0);
  await expect(home.page.locator("#faq")).toHaveCount(0);
  await expect(home.page.getByTestId("hours-special")).toHaveCount(0);
  await expect(home.page.getByTestId("rating-badge")).toHaveCount(0);
  await expect(home.page.getByTestId("rating-line")).toContainText("عدد التقييمات 1,903");
  await expect(
    home.page.getByRole("heading", { name: "مدربون معتمدون معك من أول يوم" }),
  ).toBeVisible();
  await home.close();
  expect((await page.request.get("/terms", { maxRedirects: 0 })).status()).toBe(404);
  await page.goto("/admin/content/settings");
  for (const id of TOUCHED) {
    await expect(page.getByTestId(`setting-badges-${id}`)).toContainText(SETTINGS.statuses.default);
  }
});
