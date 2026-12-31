import {
  createOrder,
  markOrderPaid,
  runInstallmentPlans,
  type Db,
  claimInstallmentMessage,
  finishInstallmentMessage,
} from "@masar/db";
import {
  createPlan,
  installmentOrderInput,
  setInstallmentsEnabled,
  testPhone,
} from "@masar/db/test-support";
import { expect, test, type Page } from "@playwright/test";
import { expectNoAxeViolations } from "./admin-axe";
import { field } from "./admin-catalog-support";
import { newClub, newStaff, signIn, TEXT } from "./admin-support";
import { testDb } from "./payments-support";

/** متابعة خطط التقسيط (القرار 220، الدفعة 4): المجمَّد أولًا، وتسجيل قسطه يعيده، والموعد، والإنهاء. */
const DESK = TEXT.sales.installmentDesk;
const PATH = "/admin/sales/installments";
const DAY_MS = 86_400_000;
const PRICE = 149_900;
const ago = (days: number) => new Date(Date.now() - days * DAY_MS);

let db: Db;

test.beforeAll(() => {
  db = testDb();
});

test.afterAll(async () => {
  await db.$disconnect();
});

type Club = Awaited<ReturnType<typeof newClub>>;

/** يوم كامل في الماضي: الدورة، ثم إرسال كل ما في الطابور. */
async function dayRun(days: number): Promise<void> {
  const now = ago(days);
  await runInstallmentPlans(db, now, () => undefined);
  let claim = await claimInstallmentMessage(db, now);
  while (claim !== null) {
    await finishInstallmentMessage(db, claim, { decision: { kind: "sent" }, status: 200 }, now);
    claim = await claimInstallmentMessage(db, now);
  }
}

async function plans(club: Club, starts: readonly number[]): Promise<void> {
  const year = await createPlan(db, club.id, { priceMinor: PRICE, durationMonths: 12 });
  await setInstallmentsEnabled(db, club.id, true);
  const base = Math.floor(Math.random() * 1_000_000);
  for (const [index, days] of starts.entries()) {
    const now = ago(days);
    const product = { clubId: club.id, slug: year.slug, priceMinor: PRICE };
    const input = await installmentOrderInput(db, product, testPhone(base + index), { now });
    const created = await createOrder(db, input);
    if (!created.ok) throw created.error;
    const { orderId } = created.value;
    const payment = {
      ...{ provider: "test_pay", providerPaymentId: `first-${orderId}` },
      ...{ amountMinor: 29_900, currency: "SAR" },
    };
    const paid = await markOrderPaid(db, { orderId, payment, actor: "provider", now });
    if (!paid.ok) throw paid.error;
  }
}

async function shot(page: Page, name: string): Promise<void> {
  const directory = process.env.IMPORT_SHOTS_DIR;
  if (directory !== undefined) {
    const width = String(page.viewportSize()?.width);
    await page.screenshot({ path: `${directory}/plans-${name}-${width}.png`, fullPage: true });
  }
}

test("المجمَّد في المقدمة، ودفعته في النادي تعيده، ثم موعد جديد وإنهاء", async ({ page }) => {
  const club = await newClub(db);
  await plans(club, [36, 31, 5]);
  await dayRun(6);
  await dayRun(2);
  await signIn(page, await newStaff(db, club, { withTotp: true }));
  await page.goto(PATH);
  const rows = page.getByTestId("installment-plans").locator("tbody tr");
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText(DESK.stages.suspended);
  await expectNoAxeViolations(page, "خطط التقسيط");
  await shot(page, "list");

  await rows.first().getByRole("link").click();
  await expect(page.getByText(DESK.plan.gate)).toBeVisible();
  await expect(page.getByTestId("plan-schedule").locator("tbody tr")).toHaveCount(4);
  await expectNoAxeViolations(page, "خطط التقسيط");
  await shot(page, "plan");

  await page.getByRole("link", { name: DESK.plan.actions.payment }).click();
  await shot(page, "payment");
  await field(page, DESK.payment.reference).fill(`RC-${String(Date.now())}`);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: DESK.payment.submit }).click();
  await expect(page.getByText(TEXT.notices.installment_paid)).toBeVisible();
  await expect(page.getByText(DESK.stages.upcoming, { exact: true })).toBeVisible();

  await page.getByRole("link", { name: DESK.plan.actions.reschedule }).click();
  const soon = new Date(Date.now() + 3 * DAY_MS).toISOString().slice(0, 10);
  await field(page, DESK.reschedule.dueOn).fill(soon);
  await page.getByRole("button", { name: DESK.reschedule.submit }).click();
  await expect(page.getByText(TEXT.notices.installment_rescheduled)).toBeVisible();

  await page.getByRole("link", { name: DESK.plan.actions.end }).click();
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: DESK.end.submit }).click();
  await expect(page.getByText(TEXT.notices.installment_plan_ended)).toBeVisible();
  await expect(page.getByRole("link", { name: DESK.plan.actions.payment })).toHaveCount(0);
});

test("المبيعات ترى الخطط بلا أفعال المال، والمحرر لا يراها", async ({ page }) => {
  const club = await newClub(db);
  await plans(club, [5]);
  await signIn(page, await newStaff(db, club, { role: "sales", withTotp: true }));
  await page.goto(`${PATH}?view=running`);
  await page.getByTestId("installment-plans").getByRole("link").click();
  await expect(page.getByTestId("plan-schedule")).toBeVisible();
  await expect(page.getByRole("link", { name: DESK.plan.actions.end })).toHaveCount(0);
  expect((await page.goto(`${page.url()}/payment`))?.status()).toBe(404);
  await page.context().clearCookies();
  await signIn(page, await newStaff(db, club, { role: "editor", withTotp: true }));
  expect((await page.goto(PATH))?.status()).toBe(404);
});
