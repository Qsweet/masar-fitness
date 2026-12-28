import { REMINDER_COOLDOWN_HOURS } from "../src/config/admin-abandoned";
import { markOrderPaid, type Db } from "@masar/db";
import { unwrap } from "@masar/db/test-support";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { expectNotFound, statValue } from "./admin-pages-support";
import {
  maskOf,
  PLAN_PRICE,
  PLAN_PRICE_TEXT,
  SALES,
  seedLapsedOrder,
  seedPaidOrder,
  seedPendingOrder,
  seedPlan,
  type SeededOrder,
} from "./admin-sales-support";
import { newClub, newStaff, signIn, type Club } from "./admin-support";
import { testDb } from "./payments-support";

/**
 * «السلال المتروكة» في اللوحة (`server/admin/actions/abandoned.ts`): الطلب المعلّق والمنتهية مهلته
 * يظهران بجوال مقنَّع وأرقام البلاطات منهما، والتذكير الآلي وفتح واتساب يُسجَّلان في سجل التدقيق.
 * خادم الاختبار بلا `MESSAGING_WEBHOOK_URL` وعلى عنوان الجهاز نفسه، فقناة الرسائل «معاينة» تُعدّ مرسلة.
 */
const ABANDONED = "/admin/sales/abandoned";
const text = SALES.abandoned;
const stats = text.stats;
const WA_URL = /^https:\/\/wa\.me\/(\d+)\?text=(.+)$/;
const DOUBLE_PRICE_TEXT = "2,998";

let db: Db;

test.beforeAll(() => {
  db = testDb();
});

test.afterAll(async () => {
  await db.$disconnect();
});

interface Seeded {
  readonly club: Club;
  readonly pending: SeededOrder;
  readonly lapsed: SeededOrder;
  readonly paid: SeededOrder;
}

/** نادٍ فيه طلب معلّق داخل مهلته، وآخر بلغ مهلته، وثالث مدفوع لا مكان له في القائمة. */
async function seedClub(): Promise<Seeded> {
  const club = await newClub(db);
  const plan = await seedPlan(db, club);
  const pending = await seedPendingOrder(db, plan, { name: "نورة العتيبي" });
  const lapsed = await seedLapsedOrder(db, club, plan);
  const paid = await seedPaidOrder(db, plan, { name: "عميل دفع" });
  return { club, pending, lapsed, paid };
}

function rowOf(page: Page, order: SeededOrder): Locator {
  return page.getByTestId("abandoned-table").locator("tbody tr").filter({
    hasText: order.reference,
  });
}

function stat(page: Page, label: string): Locator {
  return statValue(page, text.statsLabel, label);
}

function button(page: Page, template: string, order: SeededOrder): Locator {
  return page.getByRole("button", { name: template.replace("{reference}", order.reference) });
}

function recoveryAudit(orderId: string) {
  return db.auditLog.findMany({
    where: { entityId: orderId, action: { startsWith: "order.recovery_" } },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
}

/** يلتقط ما يُفتح بـ`window.open` بدل فتح نافذة إلى خارج الاختبار. */
async function captureWindowOpen(page: Page): Promise<() => Promise<string[]>> {
  await page.addInitScript(() => {
    const opened: string[] = [];
    Object.assign(window, { openedUrls: opened });
    window.open = (url) => {
      opened.push(String(url));
      return null;
    };
  });
  return () => page.evaluate(() => (window as Window & { openedUrls?: string[] }).openedUrls ?? []);
}

test("المعلّق والمنتهي يظهران بجوال مقنَّع وأرقام البلاطات منهما، والمدفوع خارج القائمة", async ({
  page,
}) => {
  const { club, pending, lapsed, paid } = await seedClub();
  await signIn(page, await newStaff(db, club, { role: "sales", withTotp: true }));
  await page.goto(ABANDONED);

  await expect(page.getByTestId("abandoned-table").locator("tbody tr")).toHaveCount(2);
  const row = rowOf(page, pending);
  await expect(row).toContainText(pending.name);
  await expect(row).toContainText(maskOf(pending.phone));
  await expect(row).toContainText(SALES.statuses.order.pending_payment);
  await expect(row).toContainText(text.followUp.waiting);
  await expect(row).toContainText(PLAN_PRICE_TEXT);
  await expect(rowOf(page, lapsed)).toContainText(SALES.statuses.order.expired);
  await expect(rowOf(page, lapsed)).toContainText(maskOf(lapsed.phone));
  // الرقم الكامل لا يخرج إلى الصفحة بأي صيغة
  const body = page.locator("body");
  await expect(body).not.toContainText(pending.phone);
  await expect(body).not.toContainText(pending.phone.slice("+966".length));
  await expect(body).not.toContainText(paid.reference);

  await expect(stat(page, stats.count)).toHaveText("2");
  await expect(stat(page, stats.value)).toContainText(DOUBLE_PRICE_TEXT);
  await expect(stat(page, stats.waiting)).toHaveText("2");
  await expect(stat(page, stats.followed)).toHaveText("0");
});

test("التذكير الآلي: يُعلن «أُرسل التذكير»، ويُسجَّل، ويصير الطلب «تمت متابعته»", async ({
  page,
}) => {
  const { club, pending, lapsed } = await seedClub();
  const owner = await newStaff(db, club, { withTotp: true });
  await signIn(page, owner);
  await page.goto(ABANDONED);
  const row = rowOf(page, pending);

  await button(page, text.remindLabel, pending).click();
  await expect(row.getByRole("status")).toHaveText(text.outcomes.reminded);
  const audit = await recoveryAudit(pending.orderId);
  expect(audit.map((entry) => [entry.action, entry.actor, entry.clubId])).toEqual([
    ["order.recovery_reminded", `staff:${owner.id}`, club.id],
  ]);
  expect(audit[0]?.data).toMatchObject({ channel: "preview", reference: pending.reference });
  // لا أثر على طلب آخر
  expect(await recoveryAudit(lapsed.orderId)).toEqual([]);

  await page.reload();
  await expect(row).toContainText(text.followUp.done);
  await expect(button(page, text.remindLabel, pending)).toHaveText(text.remindAgain);
  await expect(button(page, text.remindLabel, lapsed)).toHaveText(text.remind);
  await expect(stat(page, stats.waiting)).toHaveText("1");
  await expect(stat(page, stats.followed)).toHaveText("1");

  // تذكير ثانٍ للطلب نفسه داخل مدة التهدئة: لا يُرسل ولا يُسجَّل، والسبب معلن
  await button(page, text.remindLabel, pending).click();
  await expect(row.getByRole("status")).toHaveText(
    text.outcomes.reminded_recently.replace("{hours}", String(REMINDER_COOLDOWN_HOURS)),
  );
  expect(await recoveryAudit(pending.orderId)).toHaveLength(1);
});

test("واتساب: رابط wa.me برقم العميل ورسالة فيها مرجعه ورابط إتمامه، وكشف الرقم يُسجَّل", async ({
  page,
}) => {
  const { club, lapsed } = await seedClub();
  const owner = await newStaff(db, club, { withTotp: true });
  const opened = await captureWindowOpen(page);
  await signIn(page, owner);
  await page.goto(ABANDONED);

  await button(page, text.whatsappLabel, lapsed).click();
  await expect(rowOf(page, lapsed).getByRole("status")).toHaveText(text.outcomes.whatsapp_opened);
  const urls = await opened();
  expect(urls).toHaveLength(1);
  const match = WA_URL.exec(urls[0] ?? "");
  expect(match?.[1]).toBe(lapsed.phone.slice(1));
  const message = decodeURIComponent(match?.[2] ?? "");
  const order = await db.order.findUniqueOrThrow({ where: { id: lapsed.orderId } });
  expect(message).toContain(lapsed.reference);
  // انتهت مهلته: بدء جديد بالسعر الحالي، بلا المبلغ القديم
  expect(message).toContain("وانتهت مهلته");
  expect(message).not.toContain(PLAN_PRICE_TEXT.replace(",", ""));
  expect(message).toContain(`/ar/checkout/orders/${order.publicToken}`);

  const audit = await recoveryAudit(lapsed.orderId);
  expect(audit.map((entry) => [entry.action, entry.actor, entry.entityType])).toEqual([
    ["order.recovery_phone_revealed", `staff:${owner.id}`, "order"],
  ]);
  // السجل يحمل المرجع لا الرقم
  expect(JSON.stringify(audit[0]?.data)).not.toContain(lapsed.phone.slice(1));
  await page.reload();
  await expect(rowOf(page, lapsed)).toContainText(text.followUp.done);
  await expect(stat(page, stats.followed)).toHaveText("1");
});

test("طلب دُفع والصفحة مفتوحة: واتساب يقول «لم يعد معلّقًا» بلا رابط ولا سجل", async ({ page }) => {
  const { club, pending } = await seedClub();
  const opened = await captureWindowOpen(page);
  await signIn(page, await newStaff(db, club, { withTotp: true }));
  await page.goto(ABANDONED);
  const payment = {
    provider: "test_pay",
    providerPaymentId: `e2e-late-${pending.orderId}`,
    amountMinor: PLAN_PRICE,
    currency: "SAR",
  };
  unwrap(
    await markOrderPaid(db, {
      orderId: pending.orderId,
      payment,
      actor: "provider",
      now: new Date(),
    }),
  );
  const outcome = rowOf(page, pending).getByRole("status");

  await button(page, text.whatsappLabel, pending).click();
  await expect(outcome).toHaveText(text.outcomes.not_found);
  expect(await opened()).toEqual([]);
  await page.reload();
  await expect(rowOf(page, pending)).toHaveCount(0);
  await expect(stat(page, stats.count)).toHaveText("1");
  expect(await recoveryAudit(pending.orderId)).toEqual([]);
});

test("المحرر لا يرى السلال المتروكة: 404 بلا مرجع طلب", async ({ page }) => {
  const { club, pending } = await seedClub();
  await signIn(page, await newStaff(db, club, { role: "editor", withTotp: true }));
  await expectNotFound(page, ABANDONED);
  await expect(page.locator("body")).not.toContainText(pending.reference);
});
