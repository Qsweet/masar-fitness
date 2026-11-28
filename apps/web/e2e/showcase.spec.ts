import AxeBuilder from "@axe-core/playwright";
import { oldestClubId, type Db } from "@masar/db";
import {
  createPromotion,
  createTestShowcaseOffer,
  linkedShowcaseContent,
  showcaseOfferContent,
} from "@masar/db/test-support";
import type { ShowcaseOfferContent } from "@masar/domain";
import { expect, test, type Page } from "@playwright/test";
import { ar } from "../src/i18n/dictionaries/ar";
import { testDb } from "./payments-support";

/**
 * قسم العروض في الموقع (القرار 117) على نادي الموقع نفسه: مشروع أخير بالتتابع (يُنشئ عروضًا ثم يخفيها،
 * ويؤرشف عرض التسعير). الحالات: لا عرض، وعرض واحد عريض، وعدة عروض شبكةً وشريطًا على الهاتف، والإلحاح،
 * وبلا نهاية، والعدّاد يعدّ، والنهاية تخفيه في الطلب التالي.
 */
test.describe.configure({ mode: "serial" });

const MOBILE = { width: 390, height: 844 };
const DESKTOP = { width: 1440, height: 900 };
const HOUR = 3_600_000;
const WCAG_22_AA = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const labels = ar.offers;

let db: Db;
let clubId: string;
let planId: string;
let promotionId: string;
const created: string[] = [];

async function offer(content: ShowcaseOfferContent): Promise<string> {
  const id = await createTestShowcaseOffer(db, clubId, content);
  created.push(id);
  return id;
}

async function hideAll(): Promise<void> {
  await db.showcaseOffer.updateMany({ where: { clubId }, data: { visible: false } });
}

async function open(page: Page, path: string, size = DESKTOP): Promise<void> {
  await page.setViewportSize(size);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(path);
}

async function expectAccessible(page: Page, name: string): Promise<void> {
  const results = await new AxeBuilder({ page }).include("#offers").withTags(WCAG_22_AA).analyze();
  expect(
    results.violations.map((violation) => violation.id),
    name,
  ).toEqual([]);
}

test.beforeAll(async () => {
  db = testDb();
  clubId = (await oldestClubId(db)) ?? "";
  const plan = await db.product.findFirstOrThrow({ where: { clubId, slug: "one-year" } });
  planId = plan.id;
  promotionId = await createPromotion(db, clubId, {
    nameAr: "خصم اختبار الواجهة",
    nameEn: "Showcase test discount",
    scope: "listed_products",
    products: { create: [{ productId: planId }] },
    startsAt: new Date(Date.now() - HOUR),
    endsAt: new Date(Date.now() + 74 * HOUR),
  });
  await hideAll();
});

test.afterAll(async () => {
  await hideAll();
  await db.promotion.update({ where: { id: promotionId }, data: { status: "archived" } });
  await db.$disconnect();
});

test("لا عرض سارٍ: لا قسم عروض في الاشتراكات ولا في الرئيسية", async ({ page }) => {
  for (const path of ["/memberships", "/"]) {
    await open(page, path);
    await expect(page.locator("#offers")).toHaveCount(0);
  }
});

test("عرض واحد: بطاقة عريضة بسعر عرض التسعير والأصلي مشطوبًا، وعدّاد يعدّ، وOffer بيوم نهايته", async ({
  page,
}) => {
  await offer(linkedShowcaseContent(planId, promotionId));
  await open(page, "/memberships");
  const section = page.locator("#offers");
  await expect(section).toHaveAttribute("data-count", "1");
  const card = section.getByTestId("offer-card");
  await expect(card.getByTestId("offer-price")).toContainText("1,349.10");
  await expect(card.locator("del")).toContainText("1,499");
  await expect(card).not.toContainText("للشخص");
  const countdown = card.getByTestId("offer-countdown");
  await expect(countdown).toHaveAttribute("data-urgency", "none");
  await expect(countdown.locator('[data-unit="days"]')).toHaveText("03");
  const seconds = countdown.locator('[data-unit="seconds"]');
  const first = await seconds.textContent();
  await expect(seconds).not.toHaveText(first ?? "", { timeout: 3_000 });
  await expect(card).toContainText(labels.timeZoneNote);
  const jsonLd = await page.locator('script[type="application/ld+json"]').allTextContents();
  expect(jsonLd.join("")).toMatch(/"priceValidUntil":"\d{4}-\d{2}-\d{2}"/);
  await expectAccessible(page, "featured 1440");
  await open(page, "/memberships", MOBILE);
  await expectAccessible(page, "featured 390");
  await open(page, "/");
  await expect(page.locator("#offers [data-offer]")).toHaveCount(1);
});

test("عدة عروض: شبكة على الشاشة الواسعة، وشريط يمرر داخله وحده على الهاتف", async ({ page }) => {
  await offer(
    showcaseOfferContent({
      title: { ar: "ينتهي قريبًا", en: "Ending soon" },
      startsAt: new Date(Date.now() - HOUR),
      endsAt: new Date(Date.now() + 3 * HOUR),
      sortOrder: 1,
    }),
  );
  await offer(showcaseOfferContent({ title: { ar: "بلا نهاية", en: "No end" }, sortOrder: 2 }));
  await open(page, "/memberships");
  const cards = page.locator("#offers [data-offer]");
  await expect(cards).toHaveCount(3);
  const tops = await cards.evaluateAll((nodes) =>
    nodes.map((node) => Math.round(node.getBoundingClientRect().top)),
  );
  expect(new Set(tops).size).toBe(1);
  const urgent = cards.nth(1).getByTestId("offer-countdown");
  const urgency = await urgent.getAttribute("data-urgency");
  expect(["today", "tomorrow"]).toContain(urgency);
  await expect(urgent).toContainText(urgency === "today" ? labels.endsToday : labels.endsTomorrow);
  await expect(cards.nth(2).getByTestId("offer-countdown")).toHaveCount(0);
  await expectAccessible(page, "grid 1440");

  await open(page, "/memberships", MOBILE);
  const rail = page.getByTestId("offers-rail");
  const sizes = await rail.evaluate((node) => ({
    scroll: node.scrollWidth,
    client: node.clientWidth,
    snap: getComputedStyle(node).scrollSnapType,
    page: document.documentElement.scrollWidth,
    viewport: window.innerWidth,
  }));
  expect(sizes.scroll).toBeGreaterThan(sizes.client);
  expect(sizes.snap).toContain("mandatory");
  expect(sizes.page).toBeLessThanOrEqual(sizes.viewport);
  await expect(page.getByText(labels.swipe)).toBeVisible();
  const action = cards.first().getByRole("link");
  expect((await action.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(24);
  await cards.nth(2).scrollIntoViewIfNeeded();
  await expect(cards.nth(2)).toBeInViewport();
  await expectAccessible(page, "rail 390");
});

test("النهاية الحقيقية: العدّاد يبلغ الصفر فيختفي السعر والزر، والطلب التالي بلا العرض", async ({
  page,
}) => {
  await hideAll();
  // غير مربوط بعرض تسعير وبسعر الباقة: إجمالي عرض السعر (وفيه خصم عرض التسعير السارٍ) بلا مشطوب
  await offer(
    showcaseOfferContent({
      title: { ar: "عرض ينتهي الآن", en: "Ending now" },
      productId: planId,
      showPrice: true,
      startsAt: new Date(Date.now() - HOUR),
      endsAt: new Date(Date.now() + 10_000),
    }),
  );
  await open(page, "/memberships");
  const card = page.locator("#offers [data-offer]");
  await expect(card).toHaveCount(1);
  await expect(card.getByTestId("offer-price")).toContainText("1,349.10");
  await expect(card.locator("del")).toHaveCount(0);
  await expect(card.getByTestId("offer-countdown")).toHaveAttribute("data-urgency", "ended", {
    timeout: 20_000,
  });
  await expect(card).toContainText(labels.ended);
  await expect(card.getByRole("link", { name: labels.whatsapp })).toBeHidden();
  await expect(card.getByTestId("offer-price")).toBeHidden();
  await page.reload();
  await expect(page.locator("#offers")).toHaveCount(0);
});
