import type { Db } from "@masar/db";
import { createPromotion } from "@masar/db/test-support";
import { expect, test, type Page } from "@playwright/test";
import { ar } from "../src/i18n/dictionaries/ar";
import { CHECKOUT_ORIGIN, seedProduct } from "./admin-catalog-support";
import { newClub, newStaff } from "./admin-support";
import { testDb } from "./payments-support";
import { choose } from "./plan-picker-support";

/**
 * نهاية العرض بساعة الخادم على كل سطح يعرض سعرًا مشطوبًا (القرار 167): ساعة جهاز متأخرة لا تمدّ العرض،
 * وساعة متقدمة تُنهيه أبكر بلا حلقة تحديث، والسلة وصفحة الاشتراكات تعودان إلى سعر القائمة والصفحة مفتوحة.
 * كل اختبار بسعر قائمة خاص به: أندية الاختبارات المتوازية تظهر في الصفحة العامة نفسها. أسعار اختبار.
 */
const ENDS_IN_MS = 15_000;
const HOUR_MS = 3_600_000;
const SKEW_MS = 45_000;
/** أقصى تأخر مقبول عن نهاية الخادم: ثانية المؤقت وهامش الرسم. */
const LATE_MS = 4_000;
const PRICE_FLOOR = 3_000;
const PRICE_SPAN = 6_000;

let db: Db;

test.beforeAll(() => {
  db = testDb();
});

test.afterAll(async () => {
  await db.$disconnect();
});

interface Offer {
  readonly slug: string;
  /** سعر القائمة كما يُرسم: «3,417». */
  readonly list: string;
  readonly endsAt: Date;
}

/** نادٍ وباقة بسعر فريد، وعرض تلقائي 20% ينتهي بعد `ENDS_IN_MS`. */
async function endingOffer(): Promise<Offer> {
  const club = await newClub(db);
  const staff = await newStaff(db, club, { withTotp: true });
  const price = PRICE_FLOOR + Math.floor(Math.random() * PRICE_SPAN);
  const plan = await seedProduct(
    { db, club, staff },
    { nameAr: "باقة ساعة العرض", nameEn: "Offer clock plan", price: String(price) },
  );
  const endsAt = new Date(Date.now() + ENDS_IN_MS);
  await createPromotion(db, club.id, {
    percentBps: 2000,
    startsAt: new Date(Date.now() - HOUR_MS),
    endsAt,
  });
  return { slug: plan.slug, list: price.toLocaleString("en-US"), endsAt };
}

async function expectTotal(page: Page, slug: string, amount: string): Promise<void> {
  await page.goto(`${CHECKOUT_ORIGIN}/checkout/${slug}`);
  await expect(page.getByTestId("order-total")).toContainText(`${amount} ⃁`);
}

test("ساعة الجهاز متأخرة 45 ثانية: السعر المشطوب يزول عند نهاية الخادم لا بعدها", async ({
  page,
}) => {
  test.slow();
  const offer = await endingOffer();
  await page.clock.install({ time: new Date(Date.now() - SKEW_MS) });
  await page.goto(`${CHECKOUT_ORIGIN}/memberships/${offer.slug}`);
  const was = page.getByTestId("was-price");
  await expect(was.locator("del")).toContainText(offer.list);
  await expect(page.locator("[data-offer-timer]").getByRole("timer")).toBeVisible();

  await expect(was).toBeHidden({ timeout: ENDS_IN_MS + LATE_MS });
  expect(Date.now()).toBeLessThan(offer.endsAt.getTime() + LATE_MS);
  await expect(page.getByTestId("base-price")).toContainText(offer.list);
  // بيانات الخادم تصل بلا إعادة تحميل: لا عدّاد ولا مشطوب
  await expect(page.locator("[data-offer-timer]")).toHaveCount(0, { timeout: ENDS_IN_MS });
  await expect(was).toHaveCount(0);
  await expectTotal(page, offer.slug, offer.list);
});

test("ساعة الجهاز متقدمة 45 ثانية: العرض يُخفى أبكر (الاتجاه الآمن) بطلب تحديث واحد", async ({
  page,
}) => {
  test.slow();
  const offer = await endingOffer();
  await page.clock.install({ time: new Date(Date.now() + SKEW_MS) });
  // طلبات تحديث بيانات الصفحة نفسها، لا الجلب المسبق لروابطها
  let refreshes = 0;
  page.on("request", (request) => {
    const headers = request.headers();
    const samePage = new URL(request.url()).pathname.endsWith(`/memberships/${offer.slug}`);
    if (samePage && headers.rsc !== undefined && headers["next-router-prefetch"] === undefined) {
      refreshes += 1;
    }
  });
  await page.goto(`${CHECKOUT_ORIGIN}/memberships/${offer.slug}`);
  await expect(page.getByTestId("base-price")).toBeVisible();
  await expect(page.getByTestId("base-price")).toContainText(offer.list);
  await expect(page.getByTestId("was-price")).toBeHidden();
  expect(Date.now()).toBeLessThan(offer.endsAt.getTime());

  // الخادم ما زال يعرض الخصم حتى نهايته؛ الصفحة تبقى على سعر القائمة ولا تدور في حلقة تحديث
  await page.waitForTimeout(LATE_MS + LATE_MS);
  expect(refreshes).toBeLessThanOrEqual(1);
  await expect(page.getByTestId("was-price")).toBeHidden();
  await page.waitForTimeout(Math.max(0, offer.endsAt.getTime() - Date.now()) + LATE_MS);
  await expectTotal(page, offer.slug, offer.list);
});

test("السلة وصفحة الاشتراكات مفتوحتان عند نهاية العرض: تعودان إلى سعر القائمة بلا إعادة تحميل", async ({
  page,
}) => {
  test.slow();
  const offer = await endingOffer();
  await page.goto(`${CHECKOUT_ORIGIN}/memberships/${offer.slug}`);
  await page.getByRole("button", { name: ar.plan.buyOnline }).first().click();
  // «اشترِ» يفتح صفحة الشراء مباشرة (القرار 176)؛ السلة تبقى محفوظة وتُفتح برابطها
  await expect(page).toHaveURL(/\/checkout\/[a-z0-9-]+\?added=[0-9a-f-]{36}$/);
  await page.goto(`${CHECKOUT_ORIGIN}/cart`);
  const cartWas = page.getByTestId("was-price");
  await expect(cartWas.locator("del")).toContainText(offer.list);
  await expect(page.locator("[data-offer-timer]")).toHaveCount(0);

  const grid = await page.context().newPage();
  await grid.goto(`${CHECKOUT_ORIGIN}/memberships`);
  await choose(grid, offer.slug);
  const struck = grid
    .locator("#plans del")
    .filter({ hasText: offer.list })
    .filter({ visible: true });
  await expect(struck).not.toHaveCount(0);

  await expect(cartWas).toBeHidden({ timeout: ENDS_IN_MS + LATE_MS });
  await expect(struck).toHaveCount(0, { timeout: LATE_MS });
  expect(Date.now()).toBeLessThan(offer.endsAt.getTime() + LATE_MS + LATE_MS);
  // بعد وصول بيانات الخادم: إجمالي السلة بسعر القائمة، وبطاقته في الشبكة بلا شطب
  await expect(page.getByTestId("order-total")).toContainText(`${offer.list} ⃁`, {
    timeout: ENDS_IN_MS,
  });
  await expect(cartWas).toHaveCount(0);
  await expect(grid.locator("#plans")).toContainText(offer.list);
  await expect(grid.locator("#plans del").filter({ hasText: offer.list })).toHaveCount(0, {
    timeout: ENDS_IN_MS,
  });
});
