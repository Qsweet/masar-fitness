import { expectNoAxeViolations } from "./admin-axe";
import type { Db } from "@masar/db";
import { expect, test, type Page } from "@playwright/test";
import { newClub, newStaff, setTheme, signIn, TEXT } from "./admin-support";
import { testDb } from "./payments-support";
import {
  expectNoOverflow,
  field,
  openSetting,
  revertSetting,
  saveSetting,
  SETTINGS,
  shot,
} from "./settings-support";

/**
 * «إعدادات الموقع» في اللوحة (ADMIN_A3_CONTENT §5، §9) على نادي اختبار: النموذج المرسوم من شكل الإعداد،
 * والقوائم (إضافة وحذف وترتيب)، ورفض الحقول بخطئها، والصلاحيات، والفرق في صفحة النشر، وفحص الوصول.
 */
const ERRORS = TEXT.errors;
let db: Db;

test.beforeAll(() => {
  db = testDb();
});

test.afterAll(async () => {
  await db.$disconnect();
});

async function expectAccessible(page: Page, name: string): Promise<void> {
  await expectNoAxeViolations(page, name);
  await expectNoOverflow(page, name);
}

async function manager(page: Page) {
  const club = await newClub(db);
  await signIn(page, await newStaff(db, club, { role: "manager", withTotp: true }));
  return club;
}

test("الفهرس: المجموعات الثلاث بحالاتها، والمستورد معلَّم بانتظار تأكيد المالك", async ({
  page,
}) => {
  await manager(page);
  await page.goto("/admin/content/settings");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(SETTINGS.title);
  for (const group of ["club", "home", "pages"] as const) {
    await expect(page.getByTestId(`settings-${group}`)).toBeVisible();
  }
  await expect(page.getByTestId("setting-badges-home.faq")).toContainText("4 بانتظار تأكيدك");
  await expect(page.getByTestId("setting-badges-legal.terms")).toContainText(SETTINGS.legalReview);
  await expect(page.getByTestId("setting-badges-legal.terms")).toContainText(
    SETTINGS.unpublishedPage,
  );
  await expect(page.getByTestId("setting-badges-club.contact")).toContainText(
    SETTINGS.statuses.default,
  );
  await page.getByRole("link", { name: `افتح ${SETTINGS.items["club.hours"].title}` }).click();
  await expect(page).toHaveURL(/\/admin\/content\/settings\/club\.hours$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    SETTINGS.items["club.hours"].title,
  );
});

test("التواصل: العنوان المؤكد افتراضيًا، والحقل المرفوض بخطئه، والحفظ يطبّع ويظهر في فرق النشر", async ({
  page,
}) => {
  await manager(page);
  await openSetting(page, "club.contact");
  await expect(field(page, "street.ar")).toHaveValue("4870 الطريق الدائري الغربي، 8177، حي الرحاب");
  await expect(field(page, "mapUrl")).toHaveValue("https://maps.app.goo.gl/YBbFEXF2StKmbn137");
  await expect(field(page, "plusCode")).toHaveValue("CW53+4G");
  await expect(field(page, "email")).toHaveValue("");

  await field(page, "whatsapp").fill("12345");
  await field(page, "mapUrl").fill("https://evil.example/maps");
  await page.getByRole("button", { name: SETTINGS.form.save }).click();
  await expect(page.getByText(ERRORS["settings.format_mobile"])).toBeVisible();
  await expect(page.getByText(ERRORS["settings.format_url"])).toBeVisible();
  // ما كُتب يعود كما هو
  await expect(field(page, "whatsapp")).toHaveValue("12345");

  await field(page, "whatsapp").fill("050 000 0001");
  await field(page, "mapUrl").fill("https://maps.app.goo.gl/YBbFEXF2StKmbn137");
  await saveSetting(page);
  await expect(field(page, "whatsapp")).toHaveValue("+966500000001");
  await expect(page.getByTestId("setting-badges-club.contact")).toContainText(
    SETTINGS.statuses.draft,
  );

  await page.goto("/admin/content/publish");
  const diff = page.getByTestId("settings-diff");
  await expect(diff).toContainText(SETTINGS.items["club.contact"].title);
  await expect(diff).toContainText("+966553240111");
  await expect(diff).toContainText("+966500000001");

  await revertSetting(page, "club.contact");
  await expect(field(page, "whatsapp")).toHaveValue("+966553240111");
  await expect(page.getByTestId("setting-badges-club.contact")).toContainText(
    SETTINGS.statuses.default,
  );
});

const RETRY_MS = 2000;

/** نقرة الحفظ قبل اكتمال الترطيب قد لا ترسل النموذج: تُعاد حتى تظهر رسالة الرفض. */
async function expectRejected(page: Page, message: string, name: string): Promise<void> {
  await expect(async () => {
    await page.getByRole("button", { name: SETTINGS.form.save }).click();
    await expect(page.getByText(message), name).toBeVisible({ timeout: RETRY_MS });
  }).toPass();
}

test("تقييم Google: السطر مفعَّل برقمَي المالك، والرقم غير الصالح يُرفض، والإطفاء يُحفظ فارغًا", async ({
  page,
}) => {
  await manager(page);
  await openSetting(page, "club.rating");
  await expect(field(page, "showLine")).toBeChecked();
  await expect(field(page, "value")).toHaveValue("4.5");
  await expect(field(page, "count")).toHaveValue("1903");
  await expect(field(page, "show")).not.toBeChecked();
  const save = page.getByRole("button", { name: SETTINGS.form.save });

  // كل قيمة مرفوضة في تحميل جديد للنموذج: رسالة الرفض السابقة لا تُحسب للقيمة التالية
  const rejected: readonly (readonly ["value" | "count", string, keyof typeof ERRORS])[] = [
    ["value", "5.1", "settings.format_rating"],
    ["value", "0.9", "settings.format_rating"],
    ["value", "4", "settings.format_rating"],
    ["count", "1,903", "settings.format_int"],
    ["count", "-5", "settings.format_int"],
    ["count", "1.5", "settings.format_int"],
    ["count", "0", "settings.count_min"],
  ];
  for (const [name, value, reason] of rejected) {
    await openSetting(page, "club.rating");
    await field(page, name).fill(value);
    await expectRejected(page, ERRORS[reason], `${name} ${value}`);
    await expect(field(page, name)).toHaveValue(value);
  }
  // السطر مفعَّل بلا رقمين: مرفوض
  await field(page, "value").fill("");
  await field(page, "count").fill("");
  await save.click();
  await expect(page.getByText(ERRORS["settings.required"])).toHaveCount(2);
  // مطفأً يُحفظ فارغًا، ومفعَّلًا يُحفظ برقمين صالحين
  await field(page, "showLine").uncheck();
  await saveSetting(page);
  await openSetting(page, "club.rating");
  await expect(field(page, "showLine")).not.toBeChecked();
  await expect(field(page, "value")).toHaveValue("");
  await field(page, "showLine").check();
  await field(page, "value").fill("4.6");
  await field(page, "count").fill("1900");
  await saveSetting(page);
  await expect(field(page, "count")).toHaveValue("1900");
  await page.goto("/admin/content/publish");
  await expect(page.getByTestId("settings-diff")).toContainText(
    SETTINGS.items["club.rating"].title,
  );
});

test("الأسئلة: بند معلَّق لا يُظهَر، وإضافة سؤال وترتيبه وحذفه", async ({ page }) => {
  await manager(page);
  await openSetting(page, "home.faq");
  const list = page.getByTestId("list-f-items");
  await expect(list.locator("> li")).toHaveCount(4);

  await field(page, "items.0.visible").check();
  await page.getByRole("button", { name: SETTINGS.form.save }).click();
  await expect(page.getByText(ERRORS["settings.pending_visible"])).toBeVisible();

  await field(page, "items.0.pending").uncheck();
  await page.getByRole("button", { name: SETTINGS.form.add }).click();
  await expect(list.locator("> li")).toHaveCount(5);
  await field(page, "items.4.question.ar").fill("هل توجد مواقف؟");
  await field(page, "items.4.answer.ar").fill("السعر 100 ريال.");
  await page.getByRole("button", { name: SETTINGS.form.save }).click();
  // لا سعر في نص اللوحة
  await expect(page.getByText(ERRORS["settings.no_price"])).toBeVisible();
  await field(page, "items.4.answer.ar").fill("نعم، أمام النادي.");
  await field(page, "items.4.visible").check();
  // السؤال الجديد إلى أول القائمة
  for (let position = 5; position > 1; position -= 1) {
    await page
      .getByRole("button", { name: `${SETTINGS.form.up}: البند ${String(position)}` })
      .click();
  }
  await expect(field(page, "items.0.question.ar")).toHaveValue("هل توجد مواقف؟");
  await page.getByRole("button", { name: `${SETTINGS.form.remove}: البند 5` }).click();
  await expect(list.locator("> li")).toHaveCount(4);
  await saveSetting(page);
  await expect(field(page, "items.0.question.ar")).toHaveValue("هل توجد مواقف؟");
  await expect(field(page, "items.0.visible")).toBeChecked();
  await expect(field(page, "items.1.visible")).toBeChecked();
  await expect(list.locator("> li")).toHaveCount(4);
});

test("الآراء والصفحة القانونية والأوقات: الموافقة والمراجعة والتداخل شروط حفظ", async ({
  page,
}) => {
  await manager(page);
  await openSetting(page, "home.testimonials");
  await field(page, "items.0.visible").check();
  await page.getByRole("button", { name: SETTINGS.form.save }).click();
  await expect(page.getByText(ERRORS["settings.consent_required"])).toBeVisible();
  await field(page, "items.0.consent").check();
  await saveSetting(page);

  await openSetting(page, "legal.terms");
  await expect(field(page, "sections.0.heading.ar")).toHaveValue("الخدمة");
  await expect(field(page, "sections.0.body.ar")).toContainText("الطريق الدائري الغربي");
  await field(page, "published").check();
  await page.getByRole("button", { name: SETTINGS.form.save }).click();
  await expect(page.getByText(ERRORS["settings.legal_review_required"])).toBeVisible();

  await openSetting(page, "club.hours");
  await expect(page.getByTestId("list-f-specials").locator("> li")).toHaveCount(0);
  for (const index of [0, 1]) {
    await page.getByRole("button", { name: SETTINGS.form.add }).click();
    await field(page, `specials.${String(index)}.name.ar`).fill("رمضان");
    await field(page, `specials.${String(index)}.name.en`).fill("Ramadan");
    await field(page, `specials.${String(index)}.from`).fill("2027-02-08");
    await field(page, `specials.${String(index)}.to`).fill("2027-04-15");
    for (const area of ["gym", "pool"]) {
      for (const day of ["satThu", "fri"]) {
        await field(page, `specials.${String(index)}.${area}.${day}.opens`).fill("13:00");
        await field(page, `specials.${String(index)}.${area}.${day}.closes`).fill("03:00");
      }
    }
  }
  await page.getByRole("button", { name: SETTINGS.form.save }).click();
  await expect(page.getByText(ERRORS["settings.period_overlap"])).toBeVisible();
  // رمضان مع العيد (67 يومًا) في فترة واحدة مقبول
  await page.getByRole("button", { name: `${SETTINGS.form.remove}: البند 2` }).click();
  await saveSetting(page);
  await expect(field(page, "specials.0.to")).toHaveValue("2027-04-15");
  // «يوم العيد» مغلقًا: يُحفظ بالاسم والتاريخ وخانة «مغلق» وحدها، بلا أي وقت
  await page.getByRole("button", { name: SETTINGS.form.add }).click();
  await field(page, "specials.1.name.ar").fill("يوم العيد");
  await field(page, "specials.1.name.en").fill("Eid day");
  await field(page, "specials.1.from").fill("2027-04-20");
  await field(page, "specials.1.to").fill("2027-04-20");
  await field(page, "specials.1.closed").check();
  await saveSetting(page);
  await expect(field(page, "specials.1.closed")).toBeChecked();
  await expect(field(page, "specials.1.gym.satThu.opens")).toHaveValue("");
});

test("المحرر يعدّل الأسئلة، وحقائق النادي قراءةً له", async ({ page }) => {
  const club = await newClub(db);
  await signIn(page, await newStaff(db, club, { role: "editor", withTotp: true }));
  await openSetting(page, "club.contact");
  await expect(page.getByText(SETTINGS.form.readOnly)).toBeVisible();
  await expect(page.getByRole("button", { name: SETTINGS.form.save })).toHaveCount(0);
  await expect(field(page, "whatsapp")).toBeDisabled();
  await openSetting(page, "page.location");
  await field(page, "parking.ar").fill("مواقف أمام النادي.");
  await saveSetting(page);
});

test("إعداد غير معروف 404، وصفحات الإعدادات بلا مخالفات وصول في المظهرين", async ({ page }) => {
  test.slow();
  await manager(page);
  const missing = await page.goto("/admin/content/settings/no.such");
  expect(missing?.status()).toBe(404);
  const width = page.viewportSize()?.width ?? 0;
  for (const theme of ["dark", "light"] as const) {
    await setTheme(page, theme);
    for (const [name, path] of [
      ["index", "/admin/content/settings"],
      ["contact", "/admin/content/settings/club.contact"],
      ["hours", "/admin/content/settings/club.hours"],
      ["rating", "/admin/content/settings/club.rating"],
      ["faq", "/admin/content/settings/home.faq"],
      ["sections", "/admin/content/settings/home.sections"],
      ["announcement", "/admin/content/settings/site.announcement"],
      ["terms", "/admin/content/settings/legal.terms"],
    ] as const) {
      await page.goto(path);
      await expectAccessible(page, `${path} (${theme})`);
      await shot(page, `admin-settings-${name}-${String(width)}-${theme}`);
    }
  }
  await openSetting(page, "home.faq");
  await field(page, "items.0.visible").check();
  await page.getByRole("button", { name: SETTINGS.form.save }).click();
  await expect(page.getByText(ERRORS["settings.pending_visible"])).toBeVisible();
  // شريط الحفظ يلتصق بأسفل الشاشة بعد الرفض، فيغطي جزءًا من زر صغير تحته بحسب موضع التمرير ويعدّه
  // الفحص هدفًا أصغر من 24px. بطول الصفحة كاملًا يستقر الشريط في آخر النموذج ولا يغطي شيئًا.
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  await page.setViewportSize({ width, height });
  await expectAccessible(page, "home.faq بخطأ");
});
