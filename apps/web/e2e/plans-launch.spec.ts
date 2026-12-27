import { randomUUID } from "node:crypto";
import type { Db } from "@masar/db";
import { createApprovedDigitalProgram, createPromotion } from "@masar/db/test-support";
import { expect, test, type Page } from "@playwright/test";
import { demoProgram } from "../src/features/online/demo-program";
import { landingPricing } from "../src/i18n/dictionaries/online-landing-ar";
import { CHECKOUT_ORIGIN } from "./admin-catalog-support";
import { randomIp, testDb } from "./payments-support";
import { choose } from "./plan-picker-support";
import { expectNoOverflow, shot } from "./settings-support";

/**
 * باقات 2027 بعد إطلاقها (القرار 186): خمس مدد ليلا ستارت بمحتوى واحد وقائمة مزايا واحدة، وصفحة اشتراكات
 * بالشهر والتذكرتين مع الباقات القائمة. كل ما يُنشر هنا يُؤرشف في الآخر.
 */
const RUN = randomUUID().slice(0, 8);
const WIDTHS = [390, 768, 1440] as const;
const HEIGHT = 900;
const HOUR_MS = 3_600_000;
/** بطاقة فاتحة، والبطاقة البارزة الداكنة. */
const DISCOUNTED_DAYS = [90, 365];
const WAS_RED = ["rgb(185, 28, 28)", "rgb(255, 158, 149)"];
const TIERS = [
  { days: 7, name: "أسبوع واحد", priceMinor: 19_900, duration: "7 أيام" },
  { days: 30, name: "شهر واحد", priceMinor: 49_900, duration: "30 يومًا" },
  { days: 90, name: "3 أشهر", priceMinor: 129_900, duration: "90 يومًا" },
  { days: 180, name: "6 أشهر", priceMinor: 229_900, duration: "180 يومًا" },
  { days: 365, name: "12 شهرًا", priceMinor: 399_900, duration: "365 يومًا" },
];
const CLUB = [
  { slug: `e2e-launch-day-${RUN}`, name: "يوم واحد", days: 1, months: null, priceMinor: 11_500 },
  { slug: `e2e-launch-week-${RUN}`, name: "أسبوع واحد", days: 7, months: null, priceMinor: 22_700 },
  { slug: `e2e-launch-month-${RUN}`, name: "شهر واحد", days: null, months: 1, priceMinor: 43_000 },
] as const;
const [DAY, WEEK, MONTH] = CLUB;

let db: Db;
const promotions: string[] = [];
const created: string[] = [];

test.describe.configure({ mode: "serial" });

async function publishTiers(clubId: string) {
  for (const { days, name, priceMinor } of TIERS) {
    const { program } = await createApprovedDigitalProgram(
      db,
      clubId,
      priceMinor,
      demoProgram,
      days,
    );
    created.push(program.productId);
    await db.product.update({ where: { id: program.productId }, data: { nameAr: name } });
    if (DISCOUNTED_DAYS.includes(days)) {
      const id = await createPromotion(db, clubId, {
        discountKind: "fixed_amount",
        percentBps: null,
        amountMinor: 30_000,
        currency: "SAR",
        scope: "listed_products",
        products: { create: { productId: program.productId } },
      });
      promotions.push(id);
    }
  }
}

async function publishClub(clubId: string) {
  for (const { slug, name, days, months, priceMinor } of CLUB) {
    const version = {
      priceMinor,
      currency: "SAR",
      durationDays: days,
      durationMonths: months,
      validFrom: new Date(Date.now() - HOUR_MS),
    };
    const row = await db.product.create({
      data: {
        clubId,
        kind: "membership",
        slug,
        nameAr: name,
        nameEn: name,
        summaryAr: "",
        summaryEn: "",
        status: "active",
        sortOrder: -1,
        versions: { create: version },
      },
    });
    created.push(row.id);
  }
}

test.beforeAll(async () => {
  db = testDb();
  const { clubId } = await db.product.findUniqueOrThrow({ where: { slug: "three-months" } });
  // مدد اختبارات سابقة تُعرض مع هذه في صفحة واحدة
  await db.product.updateMany({
    where: { kind: "digital_program", status: "active" },
    data: { status: "archived" },
  });
  await publishTiers(clubId);
  await publishClub(clubId);
});

test.afterAll(async () => {
  await db.product.updateMany({ where: { id: { in: created } }, data: { status: "archived" } });
  await db.promotion.updateMany({
    where: { id: { in: promotions } },
    data: { status: "archived" },
  });
  await db.$disconnect();
});

test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-forwarded-for": randomIp() });
});

async function expectTiers(page: Page, gender: "male" | "female") {
  const section = page.locator("#subscribe");
  const cards = section.locator("article");
  await expect(cards).toHaveCount(TIERS.length);
  await expect(section.getByTestId("shared-features").getByRole("listitem")).not.toHaveCount(0);
  await expect(cards.getByRole("listitem")).toHaveCount(0);
  for (const [index, tier] of TIERS.entries()) {
    const card = cards.nth(index);
    await expect(card.getByRole("heading")).toHaveText(tier.name);
    await expect(card).toContainText(tier.duration);
    const best = index === TIERS.length - 1;
    await expect(card.getByText(landingPricing.bestValue)).toHaveCount(best ? 1 : 0);
    const label = (best ? landingPricing.start : landingPricing.subscribe)[gender];
    await expect(card.getByRole("link")).toHaveText(label);
  }
  await expect(section.getByText("الأكثر طلب")).toHaveCount(0);
  await expect(section.locator("s")).toHaveCount(DISCOUNTED_DAYS.length);
  for (const theme of ["light", "dark"]) {
    await page.evaluate((value) => {
      document.documentElement.dataset.theme = value;
    }, theme);
    for (const [index, color] of WAS_RED.entries()) {
      await expect(section.locator("s").nth(index)).toHaveCSS("color", color);
      await expect(section.locator("s").nth(index)).toHaveCSS("opacity", "1");
    }
  }
  const discounted = cards.filter({ has: page.locator("s") }).first();
  await expect(discounted.locator("s")).toContainText("1,299");
  await expect(discounted.locator("strong")).toContainText("999");
}

for (const width of WIDTHS) {
  test(`مدد يلا ستارت الخمس بعرض ${String(width)}`, async ({ page }) => {
    await page.setViewportSize({ width, height: HEIGHT });
    for (const gender of ["male", "female"] as const) {
      await page.goto(`/online?gender=${gender}`);
      await expectTiers(page, gender);
      await shot(page, `yalla-promotion-${gender}-${String(width)}`);
      await expectNoOverflow(page, `online ${gender} ${String(width)}`);
    }
  });

  test(`الاشتراكات بالشهر والتذكرتين بعرض ${String(width)}`, async ({ page }) => {
    await page.setViewportSize({ width, height: HEIGHT });
    await page.goto("/memberships");
    await expect(page.locator(`[data-plan="${MONTH.slug}"]`)).toBeAttached();
    await expect(page.locator('[data-plan="three-months"]')).toBeAttached();
    for (const { slug } of [DAY, WEEK]) {
      const card = page.locator(`[data-pass="${slug}"]`);
      await expect(card.getByTestId("pass-validity")).not.toBeEmpty();
      await expect(card).not.toContainText("تجميد");
    }
    await expectNoOverflow(page, `memberships ${String(width)}`);

    await page.goto("/");
    await expect(page.locator('[data-plan="three-months"]')).toBeAttached();
    await expect(page.locator(`[data-plan="${MONTH.slug}"]`)).toBeAttached();
    for (const { slug } of [DAY, WEEK]) {
      await expect(page.locator(`[data-pass="${slug}"], [data-plan="${slug}"]`)).toHaveCount(0);
    }
    await expectNoOverflow(page, `home ${String(width)}`);
  });
}

/** ما في المبدّل والبطاقات الظاهرة وموضعها، وما يلي الشبكة: يثبت عند التبديل على الهاتف. */
function pickerLayout(page: Page) {
  return page.locator("#plans").evaluate((section) => {
    const box = (node: Element) => node.getBoundingClientRect();
    const tabs = [...section.querySelectorAll("fieldset label")].map(box);
    const shown = [...section.querySelectorAll<HTMLElement>("article[data-plan]")].filter(
      (item) => getComputedStyle(item).visibility === "visible",
    );
    const [first] = shown;
    const fieldset = section.querySelector("fieldset");
    const after = section.querySelector("#compare");
    if (first === undefined || fieldset === null || after === null) {
      throw new Error("plans section is incomplete");
    }
    return {
      rows: new Set(tabs.map(({ top }) => Math.round(top))).size,
      widths: new Set(tabs.map(({ width }) => Math.round(width))).size,
      shown: shown.map((item) => item.dataset.plan),
      gap: Math.round(box(first).top - box(fieldset).bottom),
      after: Math.round(box(after).top - box(fieldset).top),
    };
  });
}

const PICKER_WIDTHS = [320, 360, 390, 430, 768, 1440];
const PHONE_BELOW = 768;
const CARD_GAP_MAX = 40;

for (const width of PICKER_WIDTHS) {
  test(`المدد الأربع بعرض ${String(width)}: المختارة هي الظاهرة، وزرها يشتريها`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: HEIGHT });
    const slugs = [MONTH.slug, "three-months", "six-months", "one-year"];
    const phone = width < PHONE_BELOW;
    for (const path of ["/memberships", "/", "/en/memberships"]) {
      await page.goto(path);
      const { after } = await pickerLayout(page);
      for (const slug of slugs) {
        await choose(page, slug);
        const layout = await pickerLayout(page);
        expect(layout.shown).toEqual(phone ? [slug] : slugs);
        expect(layout.after, `${path} ${slug}`).toBe(after);
        if (phone) {
          expect(layout).toMatchObject({ rows: 2, widths: 1 });
          expect(layout.gap).toBeLessThanOrEqual(CARD_GAP_MAX);
        }
      }
      await expectNoOverflow(page, `${path} ${String(width)}`);
    }
    await shot(page, `plan-picker-${String(width)}`);
    for (const slug of slugs) {
      await page.goto(`${CHECKOUT_ORIGIN}/memberships`);
      await choose(page, slug);
      const tile = page.locator(`#plans article[data-plan="${slug}"]`);
      const price = (await tile.innerText()).match(/[\d,]+(?= ?⃁)/gu)?.at(0) ?? "missing";
      await tile.getByRole("button", { name: "اختر" }).click();
      await expect(page).toHaveURL(new RegExp(`/checkout/${slug}\\?added=`, "u"));
      await expect(page.getByTestId("order-total")).toContainText(price);
    }
  });
}

test("الشراء يبدأ بلفظ ما يُشترى، والبيانات المنظمة وllms.txt بأسعار الباقات", async ({ page }) => {
  await page.goto(`/checkout/${MONTH.slug}`);
  await expect(page.locator("main")).toContainText("يبدأ الاشتراك من يوم الدفع");
  await expect(page.getByTestId("order-total")).toContainText("430");
  for (const { slug } of [DAY, WEEK]) {
    await page.goto(`/checkout/${slug}`);
    await expect(page.locator("main")).toContainText("تبدأ التذكرة من يوم الدفع");
    await expect(page.locator("main")).not.toContainText("يبدأ الاشتراك من يوم الدفع");
  }
  await page.goto("/memberships");
  const graph = await page.locator('script[type="application/ld+json"]').allTextContents();
  expect(graph.join("")).toContain(`#pass-${DAY.slug}`);
  expect(graph.join("")).toContain(`/memberships/${MONTH.slug}`);
  const llms = await (await page.request.get("/llms.txt")).text();
  expect(llms).toContain("| شهر واحد | شهر | 430\u00a0ر.س |");
  expect(llms).toContain("| يوم واحد | يوم واحد | 115\u00a0ر.س |");
});
