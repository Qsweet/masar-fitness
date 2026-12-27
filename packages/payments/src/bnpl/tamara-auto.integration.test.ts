import type { Db } from "@masar/db";
import {
  createDbClients,
  createPlan,
  createTestClub,
  disconnectAll,
  resetCommerceTables,
  testDatabaseUrl,
  TEST_NOW,
  type TestProduct,
} from "@masar/db/test-support";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { PaymentDeps } from "../deps";
import { reconcileOnce } from "../reconcile";
import { syncAttempt } from "../sync";
import { createHarness, newPendingOrder, startRedirect, type Harness } from "../test-support";
import { createTamaraProvider } from "./adapter";
import { BnplSimulator, SIM_TAMARA } from "./simulator";

/**
 * حساب تمارا عليه التفويض والتحصيل الآليان (القرار 141): الطلب قد يكون `authorised` أو `fully_captured`
 * حين نقرؤه، أو يصير كذلك بين قراءتنا وتفويضنا. محاكٍ في الذاكرة، ولا يثبت سلوك تمارا الفعلي.
 */
const PRICE = 149_950;
const PARALLEL = 6;
const RECONCILE_MINUTE = 3;
const NEXT_DAY_MINUTE = 24 * 60 + 1;
const AUTHORISE = /POST .*\/authorise$/u;

let db: Db;
let clients: Db[];
let plan: TestProduct;
let harness: Harness;
let sim: BnplSimulator;

beforeAll(async () => {
  [db, ...clients] = createDbClients(PARALLEL + 1) as [Db, ...Db[]];
  expect(testDatabaseUrl()).toContain("_test");
  await resetCommerceTables(db);
  plan = await createPlan(db, await createTestClub(db), { priceMinor: PRICE, durationMonths: 1 });
});

beforeEach(async () => {
  await db.$executeRaw`
    TRUNCATE audit_logs, memberships, order_discounts, order_items, orders, customers CASCADE`;
  harness = createHarness(db);
  sim = new BnplSimulator();
});

afterAll(async () => {
  await resetCommerceTables(db);
  await disconnectAll([db, ...clients]);
});

async function opened() {
  const buyer = {
    ...{ locale: "ar" as const, buyerName: "عميل اختبار", buyerPhoneE164: "+966500000001" },
    ...{
      registeredSince: TEST_NOW,
      paidHistory: { count: 0, firstPaidAt: null, lastPaidAt: null },
      itemTitle: "اشتراك",
    },
    webhookUrl: "https://site.example/api/payments/webhooks/tamara",
  };
  const deps: PaymentDeps = harness.withProvider(
    createTamaraProvider(SIM_TAMARA, { fetch: sim.fetch, buyer }),
  );
  const orderId = await newPendingOrder(db, plan.slug, PRICE);
  const { attempt } = await startRedirect(deps, orderId);
  return { deps, orderId, attemptId: attempt.id, payment: sim.only("tamara") };
}

const attemptRow = (id: string) => db.paymentAttempt.findUniqueOrThrow({ where: { id } });

/** تسوية واحدة تمامًا: طلب مفعَّل، واشتراك واحد، وتدقيق واحد، وبلا حوادث. */
async function expectSettledOnce(orderId: string, attemptId: string, providerStatus: string) {
  const order = await db.order.findUniqueOrThrow({ where: { id: orderId } });
  expect(order).toMatchObject({ status: "fulfilled", paidAmountMinor: PRICE });
  expect(await db.membership.count({ where: { orderId } })).toBe(1);
  const verified = { entityId: orderId, action: "payment_verified" };
  expect(await db.auditLog.count({ where: verified })).toBe(1);
  expect(await db.paymentIncident.count({ where: { orderId } })).toBe(0);
  expect(await attemptRow(attemptId)).toMatchObject({
    ...{ status: "captured", settlementResult: "paid", providerStatus },
  });
}

describe.each(["authorised", "fully_captured"] as const)("تمارا سبقتنا إلى %s", (status) => {
  it.each(["webhook", "return"] as const)("قبل أول قراءة من %s: تسوية بلا نداء", async (via) => {
    sim.tamaraAuto = status;
    const { deps, orderId, attemptId, payment } = await opened();
    sim.approve(payment);
    await syncAttempt(deps, attemptId, via);
    await syncAttempt(deps, attemptId, "webhook");
    expect(sim.count(AUTHORISE)).toBe(0);
    await expectSettledOnce(orderId, attemptId, status);
  });

  it("والإشعار ضاع: المطابقة تسوّي بلا نداء", async () => {
    sim.tamaraAuto = status;
    const { deps, orderId, attemptId, payment } = await opened();
    sim.approve(payment);
    harness.setMinutes(RECONCILE_MINUTE);
    await reconcileOnce(deps);
    expect(sim.count(AUTHORISE)).toBe(0);
    await expectSettledOnce(orderId, attemptId, status);
  });

  it("ومزامنات متوازية: تسوية واحدة", async () => {
    sim.tamaraAuto = status;
    const { deps, orderId, attemptId, payment } = await opened();
    sim.approve(payment);
    await Promise.all(
      clients.map((client) => syncAttempt({ ...deps, db: client }, attemptId, "webhook")),
    );
    await expectSettledOnce(orderId, attemptId, status);
  });

  it.each([409, 400])("بين قراءتنا وتفويضنا (رد %i): تُقرأ من جديد وتُسوّى", async (reply) => {
    sim.tamaraRace = { status, reply };
    const { deps, orderId, attemptId, payment } = await opened();
    sim.approve(payment);
    await syncAttempt(deps, attemptId, "webhook");
    expect(sim.count(AUTHORISE)).toBe(1);
    // الحالة الخام من القراءة الأولى (approved)، وتُصحَّح في القراءة التالية
    harness.setMinutes(NEXT_DAY_MINUTE);
    await reconcileOnce(deps);
    expect(sim.count(AUTHORISE)).toBe(1);
    await expectSettledOnce(orderId, attemptId, status);
  });
});

describe("رؤية التحصيل بعد التسوية", () => {
  it("سُوّي على authorised ثم حُصّل آليًا: الفحص اليومي يكتب fully_captured بلا أثر ثانٍ", async () => {
    sim.tamaraAuto = "authorised";
    const { deps, orderId, attemptId, payment } = await opened();
    sim.approve(payment);
    await syncAttempt(deps, attemptId, "webhook");
    await expectSettledOnce(orderId, attemptId, "authorised");
    payment.status = "fully_captured";
    harness.setMinutes(NEXT_DAY_MINUTE);
    expect(await reconcileOnce(deps)).toMatchObject({ rechecked: 1 });
    await expectSettledOnce(orderId, attemptId, "fully_captured");
  });
});
