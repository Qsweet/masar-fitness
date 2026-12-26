import type { Db } from "@masar/db";
import { createPromotion } from "@masar/db/test-support";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { ar } from "../src/i18n/dictionaries/ar";
import {
  CHECKOUT_ORIGIN,
  expectNotice,
  field,
  planUrl,
  PROMOTIONS,
  seedProduct,
} from "./admin-catalog-support";
import { newClub, newStaff, signIn, TEXT } from "./admin-support";
import { testDb } from "./payments-support";

/**
 * السعر المشطوب وعدّاد نهاية العرض (القرار 167): عرض تلقائي يُنشأ ويُفعَّل من اللوحة، فيظهر سعر القائمة
 * مشطوبًا في اللوحة والاشتراكات وصفحة الباقة، وإجمالي السلة والشراء هو المعروض نفسه؛ وبإنهائه يزول
 * الشطب. والعرض الذي ينتهي والصفحة مفتوحة يعود سعره إلى القائمة بلا إعادة تحميل. أسعار اختبار.
 */
const form = PROMOTIONS.form;
const PLAN = { nameAr: "باقة السعر المشطوب", nameEn: "Was-price plan", price: "2400" };
const LIST = "2,400";
const AFTER = "1,920";
const SHOTS = process.env.WASPRICE_SHOTS;
const ENDS_IN_MS = 15_000;
const HOUR_MS = 3_600_000;

let db: Db;

test.beforeAll(() => {
  db = testDb();
});

test.afterAll(async () => {
  await db.$disconnect();
});

function card(page: Page, slug: string): Locator {
  return page.locator(`#plans article[data-plan="${slug}"]`);
}

/** لقطة للمراجعة البصرية حين يُطلب مجلدها (`WASPRICE_SHOTS`)؛ لا تدخل في الحكم. */
async function shot(target: Page | Locator, name: string): Promise<void> {
  if (SHOTS !== undefined) {
    const width = String(("viewportSize" in target ? target : target.page()).viewportSize()?.width);
    await target.screenshot({ path: `${SHOTS}/${name}-${width}.png` });
  }
}

async function confirmStatus(page: Page, path: string, action: "activate" | "end") {
  await page.goto(`${path}/status?to=${action}`);
  await page.getByRole("button", { name: PROMOTIONS.status.submit[action] }).click();
  await expect(page).toHaveURL(/done=promotion_(activated|ended)$/);
}

async function expectTotal(page: Page, slug: string, amount: string): Promise<void> {
  await page.goto(`${CHECKOUT_ORIGIN}/checkout/${slug}`);
  await expect(page.getByTestId("order-total")).toContainText(`${amount} ⃁`);
}

test("عرض تلقائي من اللوحة: السعر مشطوب في اللوحة والموقع، والشراء بالمعروض، وبإنهائه يزول", async ({
  page,
}) => {
  test.slow();
  const club = await newClub(db);
  const owner = await newStaff(db, club, { withTotp: true });
  const plan = await seedProduct({ db, club, staff: owner }, PLAN);
  await signIn(page, owner);

  await page.goto("/admin/sales/promotions/new");
  await field(page, form.type).selectOption("automatic");
  await field(page, form.nameAr).fill("عرض اللوحة التلقائي");
  await field(page, form.nameEn).fill("Panel automatic offer");
  await field(page, form.percent).fill("20");
  await page.getByRole("button", { name: PROMOTIONS.new.submit }).click();
  await expectNotice(page, TEXT.notices.promotion_created);
  const path = new URL(page.url()).pathname;

  // مسودة: لا شطب في أي مكان
  await page.goto(`${CHECKOUT_ORIGIN}/memberships`);
  await expect(card(page, plan.slug).getByTestId("was-price")).toHaveCount(0);
  await confirmStatus(page, path, "activate");

  // اللوحة: الجدول وبطاقة السعر الساري ومعاينة البطاقة
  await page.goto("/admin/sales/plans");
  const amount = page.getByTestId("offer-amount");
  await expect(amount).toHaveCount(1);
  await expect(amount.locator("del")).toContainText(LIST);
  await expect(amount).toContainText(AFTER);
  await expect(amount).toContainText("عرض تلقائي: عرض اللوحة التلقائي");
  await expect(amount).toContainText(TEXT.sales.plans.offer.noEnd);
  await shot(page, "admin-plans");
  await page.goto(planUrl(plan, "pricing"));
  await expect(page.getByTestId("offer-amount").locator("del")).toContainText(LIST);
  await shot(page, "admin-pricing");
  await page.goto(planUrl(plan, "preview"));
  const preview = page.getByTestId("plan-preview");
  await expect(preview.getByTestId("was-price")).toHaveCount(2);
  await expect(preview).toContainText(AFTER);
  await shot(page, "admin-preview");

  // الموقع: بطاقة الشبكة وصفحة الباقة والمقارنة والبيانات المنظَّمة
  await page.goto(`${CHECKOUT_ORIGIN}/memberships`);
  const tile = card(page, plan.slug);
  await expect(tile.getByTestId("was-price")).toContainText(`${ar.plans.priceBefore} بدل ${LIST}`);
  await expect(tile.getByTestId("was-price").locator("del")).toContainText(LIST);
  await expect(tile).toContainText(`${ar.plans.priceNow} ${AFTER}`);
  await expect(tile.locator("[data-offer-timer]")).toHaveCount(0);
  // أندية اختبار أخرى تنشر باقات بالسعر نفسه بالتوازي: يكفي أن المقارنة تشطب
  await expect(page.locator("#compare del").filter({ hasText: LIST })).not.toHaveCount(0);
  await page.goto(`${CHECKOUT_ORIGIN}/memberships/${plan.slug}`);
  await expect(page.getByTestId("was-price").locator("del")).toContainText(LIST);
  const jsonLd = (
    await page.locator('script[type="application/ld+json"]').allTextContents()
  ).join();
  expect(jsonLd).toContain('"price":"1920.00"');
  expect(jsonLd).not.toContain("priceValidUntil");
  expect(jsonLd).not.toContain("aggregateRating");

  // الشراء: السلة والإجمالي بالمعروض نفسه
  await page.getByRole("button", { name: ar.plan.buyOnline }).first().click();
  // «اشترِ» يفتح صفحة الشراء مباشرة (القرار 176)؛ السلة تبقى محفوظة وتُفتح برابطها
  await expect(page).toHaveURL(/\/checkout\/[a-z0-9-]+\?added=[0-9a-f-]{36}$/);
  await page.goto(`${CHECKOUT_ORIGIN}/cart`);
  await expect(page.getByTestId("order-total")).toContainText(`${AFTER} ⃁`);
  await expect(page.getByTestId("was-price").locator("del")).toContainText(LIST);
  await expectTotal(page, plan.slug, AFTER);

  // إنهاء العرض: يزول الشطب ويعود سعر القائمة في الموقع واللوحة والشراء
  await confirmStatus(page, path, "end");
  await page.goto(`${CHECKOUT_ORIGIN}/memberships`);
  await expect(card(page, plan.slug).getByTestId("was-price")).toHaveCount(0);
  await expect(card(page, plan.slug)).toContainText(LIST);
  await expect(card(page, plan.slug)).not.toContainText(AFTER);
  await page.goto(`${CHECKOUT_ORIGIN}/memberships/${plan.slug}`);
  await expect(page.getByTestId("was-price")).toHaveCount(0);
  await expectTotal(page, plan.slug, LIST);
  await page.goto("/admin/sales/plans");
  await expect(page.getByTestId("offer-amount")).toHaveCount(0);
});

test("العرض ينتهي والصفحة مفتوحة: العدّاد يبلغ الصفر فيعود سعر القائمة، والشراء يطابقه", async ({
  page,
  browser,
}) => {
  test.slow();
  const club = await newClub(db);
  const owner = await newStaff(db, club, { withTotp: true });
  const plan = await seedProduct({ db, club, staff: owner }, PLAN);
  const endsAt = new Date(Date.now() + ENDS_IN_MS);
  await createPromotion(db, club.id, {
    nameAr: "عرض ينتهي الآن",
    nameEn: "Ending now",
    percentBps: 2000,
    startsAt: new Date(Date.now() - HOUR_MS),
    endsAt,
  });
  await page.emulateMedia({ reducedMotion: "reduce" });

  await page.goto(`${CHECKOUT_ORIGIN}/memberships/${plan.slug}`);
  const timer = page.locator("[data-offer-timer]");
  const clock = timer.getByRole("timer");
  await expect(page.getByTestId("was-price").locator("del")).toContainText(LIST);
  await expect(timer).toContainText(ar.plans.offerTimeZone);
  // الساعة الأخيرة: دقائق وثوانٍ، بلا إعلان حي، وتسمية مقروءة واحدة
  await expect(clock).toHaveAttribute("aria-live", "off");
  await expect(clock).toHaveAttribute(
    "aria-label",
    `${ar.plans.offerRemaining}: ${ar.plans.offerLessThanMinute}`,
  );
  await expect(clock.locator("[data-unit]")).toHaveCount(2);
  await expect(clock.locator('[data-unit="seconds"]')).toBeVisible();
  // بلا JavaScript: سطر التاريخ وحده، بلا أرقام مجمَّدة
  const plain = await browser.newContext({ javaScriptEnabled: false });
  const still = await plain.newPage();
  await still.goto(`${CHECKOUT_ORIGIN}/memberships/${plan.slug}`);
  await expect(still.locator("[data-offer-timer]")).toContainText(ar.plans.offerTimeZone);
  await expect(still.locator("[data-offer-timer] [data-unit]")).toHaveCount(0);
  await plain.close();
  const jsonLd = (
    await page.locator('script[type="application/ld+json"]').allTextContents()
  ).join();
  expect(jsonLd).toMatch(/"priceValidUntil":"\d{4}-\d{2}-\d{2}"/);
  await shot(page, "timer-last-minute");

  // الصفر: يختفي المشطوب والمخفَّض فورًا ويظهر سعر القائمة، ثم تصل بيانات الخادم بلا إعادة تحميل
  await expect(page.getByTestId("was-price")).toBeHidden({ timeout: ENDS_IN_MS * 2 });
  await expect(page.getByText(AFTER)).toBeHidden();
  await expect(timer).toHaveCount(0, { timeout: ENDS_IN_MS });
  await expect(page.getByTestId("was-price")).toHaveCount(0);
  const offer = page.locator("section[aria-labelledby=plan-title]");
  await expect(offer).toContainText(LIST);
  await expect(offer).not.toContainText(AFTER);
  expect(Date.now()).toBeGreaterThanOrEqual(endsAt.getTime());
  await expectTotal(page, plan.slug, LIST);

  await page.goto(`${CHECKOUT_ORIGIN}/memberships`);
  await expect(card(page, plan.slug).getByTestId("was-price")).toHaveCount(0);
  await expect(card(page, plan.slug)).toContainText(LIST);
});
