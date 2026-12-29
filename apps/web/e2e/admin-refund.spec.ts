import { randomUUID } from "node:crypto";
import type { Db } from "@masar/db";
import { expect, test } from "@playwright/test";
import { expectNoAxeViolations } from "./admin-axe";
import { seedEnrollment, seedProgram } from "./admin-online-support";
import { orderUrl, SALES, seedPaidOrder, seedPlan } from "./admin-sales-support";
import { formAlert, newClub, newStaff, setTheme, signIn, TEXT } from "./admin-support";
import { testDb } from "./payments-support";

/** تسجيل استرداد كلي أُعيد ماله (القراران 180 و214): الصلاحية والنص والنتيجة. */
const text = SALES.orders.refund;
const REASON = "طلب العميل الإلغاء في أسبوعه الأول";
let db: Db;

test.beforeAll(() => {
  db = testDb();
});

test.afterAll(async () => {
  await db.$disconnect();
});

test("المدير يسجّل الاسترداد مرة واحدة فيُغلق وصول الطلب، والمبيعات لا ترى الزر ولا الصفحة", async ({
  page,
}) => {
  test.slow();
  const club = await newClub(db);
  const { orderId } = await seedEnrollment(db, await seedProgram(db, club), "saad@example.test");
  // الرقم فريد في القاعدة، والاختبار يعمل بمقاسين عليها نفسها
  const reference = `RF-${randomUUID()}`;
  const url = `/admin/sales/orders/${orderId}`;
  await signIn(page, await newStaff(db, club, { role: "manager", withTotp: true }));
  await page.goto(url);
  await page.getByRole("link", { name: text.open }).click();
  await expect(page).toHaveURL(new RegExp(`${url}/refund$`));
  const list = page.getByTestId("refund-consequences");
  for (const line of [...text.consequences, text.digital.period])
    await expect(list).toContainText(line);
  for (const theme of ["dark", "light"] as const) {
    await setTheme(page, theme);
    await page.reload();
    await expectNoAxeViolations(page, `${theme} refund form`);
  }
  const submit = page.getByRole("button", { name: text.submit });
  await page.getByLabel(text.reference).fill(reference);
  await page.getByLabel(text.reason).fill("     ");
  await page.getByLabel(text.confirm).check();
  await submit.click();
  await expect(formAlert(page)).toHaveText(TEXT.errors["refund.reason_invalid"]);
  await page.getByLabel(text.reference).fill(reference);
  await page.getByLabel(text.reason).fill(REASON);
  await page.getByLabel(text.confirm).check();
  await submit.click();

  await expect(page).toHaveURL(new RegExp(`${url}\\?done=order_refund_recorded$`));
  await expect(page.getByText(TEXT.notices.order_refund_recorded)).toBeVisible();
  await expect(page.getByRole("link", { name: text.open })).toHaveCount(0);
  const timeline = page.getByTestId("order-timeline");
  await expect(timeline).toContainText(TEXT.audit.salesActions.order_refund_recorded);
  await expect(timeline).not.toContainText(REASON);
  const order = await db.order.findUniqueOrThrow({
    where: { id: orderId },
    include: { refunds: true, digitalEnrollment: true },
  });
  expect(order.status).toBe("refunded");
  expect(order.refunds).toMatchObject([{ status: "completed", providerRefundId: reference }]);
  expect(order.digitalEnrollment?.expiresAt?.getTime()).toBeLessThanOrEqual(Date.now());
  await page.goto(`${url}/refund`);
  await expect(page.getByText(text.unavailable)).toBeVisible();
  await expect(submit).toHaveCount(0);

  await page.context().clearCookies();
  const other = await seedEnrollment(db, await seedProgram(db, club), "nasser@example.test");
  await signIn(page, await newStaff(db, club, { role: "sales", withTotp: true }));
  await page.goto(`/admin/sales/orders/${other.orderId}`);
  await expect(page.getByRole("link", { name: text.open })).toHaveCount(0);
  const refused = await page.goto(`/admin/sales/orders/${other.orderId}/refund`);
  expect(refused?.status()).toBe(404);
});

test("اشتراك النادي: أثره مكتوب قبل الزر، ويتوقف مع التسجيل", async ({ page }) => {
  const club = await newClub(db);
  const order = await seedPaidOrder(db, await seedPlan(db, club));
  await signIn(page, await newStaff(db, club, { role: "manager", withTotp: true }));
  await page.goto(orderUrl(order));
  await page.getByRole("link", { name: text.open }).click();
  const list = page.getByTestId("refund-consequences");
  for (const line of [text.membership.stops, text.crm]) await expect(list).toContainText(line);
  await expect(list).not.toContainText(text.digital.period);
  await expectNoAxeViolations(page, "membership refund form");
  await page.getByLabel(text.reference).fill(`RF-${randomUUID()}`);
  await page.getByLabel(text.reason).fill(REASON);
  await page.getByLabel(text.confirm).check();
  await page.getByRole("button", { name: text.submit }).click();
  await expect(page).toHaveURL(/done=order_refund_recorded$/);
  await expect(page.getByText(SALES.statuses.membership.cancelled)).toBeVisible();
  await expect(page.getByRole("link", { name: text.open })).toHaveCount(0);
});
