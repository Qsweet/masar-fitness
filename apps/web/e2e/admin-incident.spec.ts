import AxeBuilder from "@axe-core/playwright";
import type { Db } from "@masar/db";
import type { TestProduct } from "@masar/db/test-support";
import { expect, test, type Page } from "@playwright/test";
import { orderUrl, SALES, seedPaidOrder, seedPlan, type SeededOrder } from "./admin-sales-support";
import { formAlert, newClub, newStaff, setTheme, signIn, TEXT, type Club } from "./admin-support";
import { testDb } from "./payments-support";

/** إغلاق حادثة دفع معكوسة من اللوحة (ENG-078): الصلاحية، والنص المعلن قبل الزر، والنتيجة. */
const WCAG_22_AA = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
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

async function reverse(order: SeededOrder): Promise<string> {
  const row = await db.paymentIncident.create({
    data: {
      clubId: club.id,
      orderId: order.orderId,
      kind: "provider_reversed",
      data: {},
      openedAt: new Date(),
    },
  });
  return row.id;
}

async function expectAccessible(page: Page, name: string): Promise<void> {
  const results = await new AxeBuilder({ page }).withTags(WCAG_22_AA).analyze();
  expect(
    results.violations.map(({ id }) => id),
    name,
  ).toEqual([]);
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
  for (const line of [...text.consequences, text.membership.current, text.queued]) {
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
