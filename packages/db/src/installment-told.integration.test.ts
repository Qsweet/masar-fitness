import { afterAll, beforeAll, expect, it } from "vitest";
import {
  claimInstallmentMessage,
  confirmInstallmentMessage,
  createDb,
  createOrder,
  findInstallmentPlan,
  finishInstallmentMessage,
  markOrderPaid,
  runInstallmentPlans,
  staffActor,
  type Db,
} from "./index";
import {
  createPlan,
  createTestClub,
  createTestStaff,
  failure,
  installmentOrderInput,
  resetCommerceTables,
  setInstallmentsEnabled,
  testDatabaseUrl,
  testPhone,
  unwrap,
} from "./test-support";

/** من أوقف رسائل النادي لا يصله رابط القسط (القرار 220، الدفعة 6): مهلته تبدأ من إبلاغ الموظف له. */
const PRICE = 149_900;
const on = (date: string) => new Date(`${date}T09:00:00.000Z`);
const PAID = on("2027-01-10");

let db: Db;
beforeAll(async () => {
  db = createDb(testDatabaseUrl());
  await resetCommerceTables(db);
});
afterAll(async () => {
  await resetCommerceTables(db);
  await db.$disconnect();
});

it("لا يُجمَّد قبل إبلاغه، ثم يُجمَّد بعد المهلة", async () => {
  const clubId = await createTestClub(db);
  const actor = staffActor((await createTestStaff(db, clubId)).id);
  await setInstallmentsEnabled(db, clubId, true);
  const { slug } = await createPlan(db, clubId, { priceMinor: PRICE, durationMonths: 12 });
  const product = { clubId, slug, priceMinor: PRICE };
  const input = await installmentOrderInput(db, product, testPhone(1), { now: PAID });
  const { orderId } = unwrap(await createOrder(db, input));
  const payment = {
    ...{ provider: "test_pay", providerPaymentId: "first-told" },
    ...{ amountMinor: 29_900, currency: "SAR" },
  };
  unwrap(await markOrderPaid(db, { orderId, payment, actor: "provider", now: PAID }));
  const statusOn = async (date: string) => {
    await runInstallmentPlans(db, on(date), () => undefined);
    return (await findInstallmentPlan(db, orderId))?.status;
  };
  await statusOn("2027-02-09");
  const claim = await claimInstallmentMessage(db, on("2027-02-09"));
  if (claim === null) throw new Error("لا رسالة");
  const refused = { decision: { kind: "review", reason: "opted_out" } as const, status: null };
  await finishInstallmentMessage(db, claim, refused, on("2027-02-09"));
  expect(await statusOn("2027-02-20")).toBe("active");
  const told = { orderId, clubId, actor, now: on("2027-02-20"), sequence: 1, kind: "due" as const };
  unwrap(await confirmInstallmentMessage(db, told));
  expect(failure(await confirmInstallmentMessage(db, told)).reason).toBe(
    "installments.message_not_in_review",
  );
  expect(await statusOn("2027-02-22")).toBe("active");
  expect(await statusOn("2027-02-26")).toBe("suspended");
});
