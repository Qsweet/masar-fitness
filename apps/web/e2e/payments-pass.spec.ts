import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { Db } from "@masar/db";
import { expect, test } from "@playwright/test";
import {
  ORDER_URL,
  fillBuyer,
  orderFacts,
  orderOfDemoPage,
  randomIp,
  randomMobile,
  testDb,
} from "./payments-support";

/**
 * تذكرة اليوم والأسبوع على صفحة الدفع الواحدة (القراران 174 و176)، على خادم الدفع بمزوّد الاختبار: البطاقة
 * تقول آخر يوم صالح، والشراء يفعّل تذكرة، وصاحب الاشتراك الحي يُرفض في الصفحة نفسها، والرئيسية تبدأ من
 * سعر عضوية. التذكرتان بيانات اختبار تُؤرشف في الآخر.
 */
test.describe.configure({ mode: "serial" });

const DAY_PRICE = 11_500;
const WEEK_PRICE = 22_700;
const WEEK = 7;
const VALID_DAY = "صالحة ليوم الشراء نفسه حتى منتصف الليل";
/** على التذكرة نفسها مختصرة؛ الجملة الكاملة في صفحة الدفع. */
const CARD_VALID_DAY = "حتى منتصف الليل يوم الشراء";
const BENEFIT = { labelAr: "المسبح", labelEn: "Pool", sortOrder: 0 };
const SESSION_BYTES = 32;
const HOUR_MS = 3_600_000;
const run = randomUUID().slice(0, 8);
const day = { id: "", slug: `e2e-day-${run}` };
const week = { id: "", slug: `e2e-week-${run}` };
let db: Db;
let clubId = "";

async function publishPass(pass: { slug: string }, days: number, priceMinor: number) {
  const row = await db.product.create({
    data: {
      clubId,
      kind: "membership",
      slug: pass.slug,
      nameAr: days === 1 ? "تذكرة يوم" : "تذكرة أسبوع",
      nameEn: days === 1 ? "Day pass" : "Week pass",
      summaryAr: "",
      summaryEn: "",
      status: "active",
      versions: {
        create: {
          priceMinor,
          currency: "SAR",
          durationDays: days,
          validFrom: new Date(Date.now() - HOUR_MS),
          benefits: { create: BENEFIT },
        },
      },
    },
  });
  return row.id;
}

test.beforeAll(async () => {
  db = testDb();
  const plan = await db.product.findUniqueOrThrow({ where: { slug: "three-months" } });
  clubId = plan.clubId;
  day.id = await publishPass(day, 1, DAY_PRICE);
  week.id = await publishPass(week, WEEK, WEEK_PRICE);
});

test.afterAll(async () => {
  await db.product.updateMany({
    where: { id: { in: [day.id, week.id].filter((id) => id !== "") } },
    data: { status: "archived" },
  });
  await db.$disconnect();
});

test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-forwarded-for": randomIp() });
});

test("البطاقة ← الصفحة الواحدة ← الدفع: آخر يوم صالح قبل الدفع، وتذكرة يوم واحدة مفعَّلة", async ({
  page,
}) => {
  const mobile = randomMobile();
  await page.goto("/memberships");
  const card = page.locator(`[data-pass="${day.slug}"]`);
  await expect(card.getByTestId("pass-validity")).toHaveText(CARD_VALID_DAY);
  await expect(card.getByTestId("pass-value")).toHaveCount(0);
  const weekCard = page.locator(`[data-pass="${week.slug}"]`);
  await expect(weekCard.getByTestId("pass-validity")).toContainText("آخرها");
  await expect(weekCard.getByTestId("pass-value")).toHaveText("توفّر 578 ⃁ عن شراء 7 تذاكر يومية");
  await card.getByRole("button").click();

  await expect(page).toHaveURL(new RegExp(`/checkout/${day.slug}\\?added=`, "u"));
  await expect(page.getByTestId("pass-validity")).toHaveText(VALID_DAY);
  await expect(page.getByTestId("pass-notice")).toBeVisible();
  await expect(page.getByTestId("order-total")).toContainText("115 ⃁");
  await fillBuyer(page, "", mobile);
  await page.getByRole("button", { name: /^ادفع 115 /u }).click();

  const order = await orderOfDemoPage(page, db);
  await page.getByRole("button", { name: "دفع ناجح" }).click();
  await expect(page).toHaveURL(ORDER_URL);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("تم دفع طلبك");
  await expect(page.getByTestId("pass-validity")).toHaveCount(0);
  expect(await orderFacts(db, order.orderId)).toMatchObject({
    status: "fulfilled",
    memberships: 1,
  });
  const pass = await db.membership.findFirstOrThrow({ where: { orderId: order.orderId } });
  expect(pass).toMatchObject({ status: "active", paidMonths: 0, paidDays: 1 });
});

test("بالإنجليزية: آخر يوم صالح للتذكرتين في صفحة الدفع", async ({ page }) => {
  await page.goto(`/en/checkout/${day.slug}`);
  await expect(page.getByTestId("pass-validity")).toHaveText(
    "Valid on the day of purchase only, until midnight",
  );
  await page.goto(`/en/checkout/${week.slug}`);
  await expect(page.getByTestId("pass-validity")).toContainText("its last day is");
});

test("صاحب اشتراك حي مثبت الجوال: الرفض في الصفحة نفسها، بلا طلب ولا دفع", async ({
  page,
  baseURL,
}) => {
  const mobile = randomMobile();
  await page.goto("/checkout/three-months");
  await fillBuyer(page, "", mobile);
  await page.getByRole("button", { name: /^ادفع 699 /u }).click();
  const member = await orderOfDemoPage(page, db);
  await page.getByRole("button", { name: "دفع ناجح" }).click();
  await expect(page).toHaveURL(ORDER_URL);

  const { customerId } = await db.order.findUniqueOrThrow({ where: { id: member.orderId } });
  const token = randomBytes(SESSION_BYTES).toString("hex");
  await db.customerSession.create({
    data: {
      clubId,
      customerId,
      tokenDigest: createHash("sha256").update(token).digest("hex"),
      expiresAt: new Date(Date.now() + HOUR_MS),
    },
  });
  await page
    .context()
    .addCookies([{ name: "masar_customer_session", value: token, url: baseURL ?? "" }]);

  await page.goto(`/checkout/${day.slug}`);
  await fillBuyer(page, "", mobile);
  await page.getByRole("button", { name: /^ادفع 115 /u }).click();
  await expect(page.getByRole("alert").filter({ hasText: "لك اشتراك في النادي" })).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/checkout/${day.slug}$`, "u"));
  expect(await db.order.count({ where: { customerId } })).toBe(1);
});

test("«تبدأ العضويات من» في الرئيسية سعر عضوية لا سعر تذكرة", async ({ page }) => {
  await page.goto("/");
  const from = page.getByText(/تبدأ العضويات من/u).first();
  await expect(from).toContainText("699");
  await expect(from).not.toContainText("115");
});
