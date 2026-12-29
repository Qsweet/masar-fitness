import type { Db } from "@masar/db";
import type { TestProduct } from "@masar/db/test-support";
import { expect, test, type Page } from "@playwright/test";
import { expectNoAxeViolations } from "./admin-axe";
import {
  orderLink,
  orderUrl,
  SALES,
  seedLapsedOrder,
  seedPaidOrder,
  seedPendingOrder,
  seedPlan,
  type SeededOrder,
} from "./admin-sales-support";
import { formAlert, newClub, newStaff, setTheme, signIn, TEXT, type Club } from "./admin-support";
import { testDb } from "./payments-support";

/** إغلاق حادثة دفع معكوسة من اللوحة (ENG-078): الصلاحية، والنص المعلن قبل الزر، والنتيجة. */
const text = SALES.orders.incident;
const NOTE = "راجعت لوحة المزوّد يوم الأحد، الدفعة 8841";
let db: Db;
let club: Club;
let plan: TestProduct;

test.beforeAll(() => {
  db = testDb();
});

test.afterAll(async () => {
  await db.$disconnect();
});

test.beforeEach(async () => {
  club = await newClub(db);
  plan = await seedPlan(db, club);
});

async function reverse(order: SeededOrder, kind = "provider_reversed"): Promise<string> {
  const row = await db.paymentIncident.create({
    data: {
      clubId: club.id,
      orderId: order.orderId,
      kind,
      data: {},
      openedAt: new Date(),
    },
  });
  return row.id;
}

async function expectAccessible(page: Page, name: string): Promise<void> {
  await expectNoAxeViolations(page, name);
}

test("المدير يغلق حادثة بنتيجة وملاحظة، والطلب والاشتراك كما كانا", async ({ page }) => {
  test.slow();
  const order = await seedPaidOrder(db, plan);
  const incident = await reverse(order);
  const manager = await newStaff(db, club, {
    role: "manager",
    withTotp: true,
    displayName: "هند الدوسري",
  });
  const state = () =>
    Promise.all([
      db.order.findUniqueOrThrow({ where: { id: order.orderId } }),
      db.membership.findMany({ where: { orderId: order.orderId } }),
    ]);
  const before = await state();
  await signIn(page, manager);
  await page.goto(orderUrl(order));
  await page.getByRole("link", { name: text.open }).click();
  await expect(page).toHaveURL(new RegExp(`/incident\\?incident=${incident}$`));
  const list = page.getByTestId("incident-consequences");
  for (const line of [...text.consequences, text.membership.current]) {
    await expect(list).toContainText(line);
  }
  for (const theme of ["dark", "light"] as const) {
    await setTheme(page, theme);
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    await expectAccessible(page, `${theme} incident form`);
  }
  await page.getByLabel(text.outcome).selectOption("paid_another_way");
  await page.getByLabel(text.note).fill(NOTE);
  await page.getByRole("button", { name: text.submit }).click();

  await expect(page).toHaveURL(new RegExp(`${orderUrl(order)}\\?done=incident_resolved$`));
  await expect(page.getByText(TEXT.notices.incident_resolved)).toBeVisible();
  const table = page.getByTestId("order-incidents");
  await expect(table).toContainText(text.outcomes.paid_another_way);
  await expect(table).toContainText(NOTE);
  await expect(table).toContainText("هند الدوسري");
  await expect(page.getByRole("link", { name: text.open })).toHaveCount(0);
  const timeline = page.getByTestId("order-timeline");
  await expect(timeline).toContainText(TEXT.audit.salesActions.payment_incident_resolved);
  await expect(timeline).not.toContainText(NOTE);
  for (const theme of ["dark", "light"] as const) {
    await setTheme(page, theme);
    await page.reload();
    await expectAccessible(page, `${theme} order with resolved incident`);
  }
  expect(await state()).toEqual(before);

  await page.goto(`${orderUrl(order)}/incident?incident=${incident}`);
  await expect(page.getByText(text.unavailable)).toBeVisible();
  await expect(page.getByRole("button", { name: text.submit })).toHaveCount(0);
});

test("بلا نتيجة، أو بملاحظة من فراغات: رفض برسالته، والحادثة تبقى مفتوحة", async ({ page }) => {
  const order = await seedPaidOrder(db, plan);
  const incident = await reverse(order);
  await signIn(page, await newStaff(db, club, { withTotp: true }));
  await page.goto(`${orderUrl(order)}/incident?incident=${incident}`);
  await page.getByLabel(text.note).fill(NOTE);
  await page.getByRole("button", { name: text.submit }).click();
  await expect(formAlert(page)).toHaveText(TEXT.errors["incident.outcome_invalid"]);
  await page.getByLabel(text.outcome).selectOption("payment_confirmed");
  await page.getByLabel(text.note).fill("     ");
  await page.getByRole("button", { name: text.submit }).click();
  await expect(formAlert(page)).toHaveText(TEXT.errors["incident.note_required"]);
  const row = await db.paymentIncident.findUniqueOrThrow({ where: { id: incident } });
  expect(row.resolvedAt).toBeNull();
});

test("من النظرة العامة إلى التبويب إلى الإغلاق: محاولة عالقة على طلب انتهى", async ({ page }) => {
  const order = await seedLapsedOrder(db, club, plan);
  const ended = { status: "expired", expiredAt: new Date() } as const;
  await db.order.update({ where: { id: order.orderId }, data: ended });
  await reverse(order, "stuck_pending");
  await signIn(page, await newStaff(db, club, { role: "manager", withTotp: true }));
  await page.goto("/admin");
  await page.getByRole("link", { name: new RegExp(TEXT.overview.pulse.queue.incidents) }).click();
  await expect(page).toHaveURL(/tab=incidents$/);
  await expectAccessible(page, "incidents tab");
  await orderLink(page, order.reference).click();
  await page.getByRole("link", { name: text.open }).click();
  await expect(page.getByTestId("incident-consequences")).toContainText(text.rightsUnchanged);
  await page.getByLabel(text.outcome).selectOption("payment_confirmed");
  await page.getByLabel(text.note).fill(NOTE);
  await page.getByRole("button", { name: text.submit }).click();
  await expect(formAlert(page)).toHaveText(TEXT.errors["incident.order_not_paid"]);
  await page.getByLabel(text.outcome).selectOption("no_payment");
  await page.getByLabel(text.note).fill(NOTE);
  await page.getByRole("button", { name: text.submit }).click();
  await expect(page).toHaveURL(/done=incident_resolved$/);
  await page.goto("/admin/sales/orders?tab=incidents");
  await expect(page.getByText(SALES.orders.empty.incidentsTitle)).toBeVisible();
});

test("طلب لم يُحسم: لا زر إغلاق، والسبب مكتوب", async ({ page }) => {
  const order = await seedPendingOrder(db, plan);
  await reverse(order, "amount_mismatch");
  await signIn(page, await newStaff(db, club, { role: "manager", withTotp: true }));
  await page.goto(orderUrl(order));
  await expect(page.getByTestId("order-incidents")).toContainText(text.waitsForOrder);
  await expect(page.getByRole("link", { name: text.open })).toHaveCount(0);
});

test("المبيعات ترى الحادثة بلا زر، وصفحة الإغلاق 404", async ({ page }) => {
  const order = await seedPaidOrder(db, plan);
  const incident = await reverse(order);
  await signIn(page, await newStaff(db, club, { role: "sales", withTotp: true }));
  await page.goto(orderUrl(order));
  await expect(page.getByTestId("order-incidents")).toContainText(
    SALES.statuses.incident.provider_reversed,
  );
  await expect(page.getByRole("link", { name: text.open })).toHaveCount(0);
  const response = await page.goto(`${orderUrl(order)}/incident?incident=${incident}`);
  expect(response?.status()).toBe(404);
});

test("تجديد محجوز حان دوره: النص يقول إنه يبدأ مع الإغلاق، ويبدأ بلا عامل", async ({ page }) => {
  // تجديد حُجز عند التسوية لأن سابقه مجمَّد، ثم انتهى السابق: لا يحجزه الآن إلا الحادثة
  const first = await seedPaidOrder(db, plan);
  await db.membership.updateMany({
    where: { orderId: first.orderId },
    data: { status: "frozen" },
  });
  const order = await seedPaidOrder(db, plan, { phone: first.phone });
  await db.membership.updateMany({
    where: { orderId: first.orderId },
    data: { status: "expired" },
  });
  const incident = await reverse(order);
  await signIn(page, await newStaff(db, club, { withTotp: true }));
  await page.goto(`${orderUrl(order)}/incident?incident=${incident}`);
  const list = page.getByTestId("incident-consequences");
  await expect(list).toContainText(text.membership.startsNow);
  await page.getByLabel(text.outcome).selectOption("money_returned");
  await page.getByLabel(text.note).fill(NOTE);
  await page.getByRole("button", { name: text.submit }).click();
  await expect(formAlert(page)).toHaveText(TEXT.errors["incident.would_start_membership"]);
  await page.getByLabel(text.outcome).selectOption("payment_confirmed");
  await page.getByLabel(text.note).fill(NOTE);
  await page.getByRole("button", { name: text.submit }).click();
  await expect(page).toHaveURL(/done=incident_resolved$/);
  const row = await db.membership.findFirstOrThrow({ where: { orderId: order.orderId } });
  expect(row).toMatchObject({ status: "active" });
  expect(row.endsOn).not.toBeNull();
});

test("تنبيه شحن محفظة: شريحة في النظرة العامة تفتح السجل مصفّى عليه", async ({ page }) => {
  await db.auditLog.create({
    data: {
      clubId: club.id,
      entityType: "wallet_account",
      entityId: "0193a000-0000-7000-8000-00000000beef",
      action: "wallet_topup_amount_mismatch",
      actor: "provider",
      createdAt: new Date(),
      data: { topupId: "0193a000-0000-7000-8000-00000000dead" },
    },
  });
  await signIn(page, await newStaff(db, club, { role: "manager", withTotp: true }));
  await page.goto("/admin");
  await page.getByRole("link", { name: /تنبيهات شحن المحفظة/ }).click();
  await expect(page).toHaveURL(/entity=wallet_account&actor=provider$/);
  await expect(
    page.getByText(TEXT.audit.salesActions.wallet_topup_amount_mismatch).first(),
  ).toBeVisible();
});
