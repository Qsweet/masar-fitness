import { randomUUID } from "node:crypto";
import {
  createDb,
  createOrder,
  markOrderPaid,
  recordOrderTracking,
  saveIntegration,
  type Db,
} from "@masar/db";
import {
  createPlan,
  createTestClub,
  createTestStaff,
  orderInput,
  resetCommerceTables,
  testDatabaseUrl,
  unwrap,
  type TestProduct,
} from "@masar/db/test-support";
import { CONSENT_VERSION, GA_SESSION_WINDOW_MS } from "@masar/domain";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { runDispatch } from "./dispatch";
import { sealTrackingSecret } from "./secret";
import { createFakeTransport, type FakeTransport } from "./transport";

/** القرار 172: من ختم الطلب إلى الطلب الخارج لـGA4 (ناقل وهمي، لا اتصال بـGoogle). */
const PRICE = 60_000;
const KEY = new Uint8Array(Array.from({ length: 32 }, (_, index) => index));
const SESSION_AGE_MS = 5 * 60_000;
const MS_PER_SECOND = 1000;

let db: Db;
let clubId: string;
let staffId: string;
let plan: TestProduct;
let fake: FakeTransport;
let now: Date;
let session: string;

beforeAll(async () => {
  db = createDb(testDatabaseUrl());
  await resetCommerceTables(db);
  clubId = await createTestClub(db);
  staffId = (await createTestStaff(db, clubId, { role: "owner" })).id;
  plan = await createPlan(db, clubId, { priceMinor: PRICE, durationMonths: 1, bonusMonths: 0 });
});

beforeEach(async () => {
  await db.$executeRaw`TRUNCATE tracking_outbox, order_tracking, tracking_integrations, audit_logs,
    memberships, order_discounts, order_items, orders, customers CASCADE`;
  fake = createFakeTransport();
  now = new Date();
  session = String(Math.floor((now.getTime() - SESSION_AGE_MS) / MS_PER_SECOND));
  const sealed = sealTrackingSecret(KEY, clubId, "ga4", "ga4-server-token");
  unwrap(
    await saveIntegration(db, {
      clubId,
      provider: "ga4",
      enabled: true,
      config: { measurementId: "G-ABC1234" },
      testEventCode: null,
      secret: { kind: "set", ...sealed },
      staffId,
      actor: `staff:${staffId}`,
      now,
    }),
  );
});

afterAll(async () => {
  await resetCommerceTables(db);
  await db.$disconnect();
});

async function paidOrder(gaSessionId: string | null): Promise<void> {
  const { orderId } = unwrap(await createOrder(db, orderInput(plan.slug, PRICE)));
  await recordOrderTracking(db, {
    orderId,
    consent: { analytics: true, ads: false, version: CONSENT_VERSION, at: now },
    firstTouch: null,
    lastTouch: null,
    gaClientId: "123.456",
    gaSessionId,
    fbp: null,
    fbc: null,
    scid: null,
    ttp: null,
    obref: null,
    oppref: null,
    clientIp: null,
    userAgent: null,
    pageUrl: null,
    now,
  });
  const payment = {
    provider: "test_pay",
    providerPaymentId: randomUUID(),
    amountMinor: PRICE,
    currency: "SAR",
  };
  unwrap(await markOrderPaid(db, { orderId, payment, actor: "provider", now }));
}

async function sentParams(at: Date): Promise<Record<string, unknown>> {
  const summary = await runDispatch({
    db,
    transport: fake.transport,
    adminKey: KEY,
    siteUrl: "https://masar.test",
    clock: () => at,
  });
  expect(summary).toMatchObject({ claimed: 1, sent: 1 });
  expect(fake.requests).toHaveLength(1);
  const body = JSON.parse(fake.requests[0]?.body ?? "{}") as {
    client_id?: string;
    events?: { name: string; params: Record<string, unknown> }[];
  };
  expect(body.client_id).toBe("123.456");
  expect(body.events?.[0]?.name).toBe("purchase");
  return body.events?.[0]?.params ?? {};
}

describe("المرسِل: رقم جلسة GA4", () => {
  it("طلب خُتم برقم جلسة: يخرج session_id كما خُتم", async () => {
    await paidOrder(session);
    expect((await sentParams(now)).session_id).toBe(session);
  });

  it("طلب بلا رقم جلسة: الشراء يُرسل بلا المعامل", async () => {
    await paidOrder(null);
    expect("session_id" in (await sentParams(now))).toBe(false);
  });

  it("إرسال بعد 24 ساعة من بدء الجلسة: الشراء يُرسل بلا المعامل", async () => {
    await paidOrder(session);
    const late = new Date(now.getTime() + GA_SESSION_WINDOW_MS);
    expect("session_id" in (await sentParams(late))).toBe(false);
  });
});
