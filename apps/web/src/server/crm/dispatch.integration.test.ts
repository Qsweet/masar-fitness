import {
  createDb,
  createOrder,
  markOrderPaid,
  requeueCrmReview,
  storeContactLead,
  type Db,
} from "@masar/db";
import {
  createPlan,
  createTestClub,
  orderInput,
  resetCommerceTables,
  TEST_PROVIDER,
  testDatabaseUrl,
  unwrap,
} from "@masar/db/test-support";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { runCrmDispatch, signCrmBody } from "./dispatch";

/** من الجداول إلى طلب موقّع، على قاعدة حقيقية. المستقبِل وهمي: لا نظام حقيقي. */
const PRICE = 90_000;
const target = { url: "https://crm.invalid/website_hook.php", secret: "s".repeat(40) };

interface Received {
  readonly id: string;
  readonly event: string;
  readonly data: Record<string, unknown>;
}

let db: Db;
let clubId = "";
let slug = "";
let received: Received[] = [];
let status = 200;
let now = new Date();

const receiver: typeof fetch = (_url, init) => {
  const headers = new Headers(init?.headers);
  const body = init?.body as string;
  const timestamp = headers.get("X-Masar-Timestamp") ?? "";
  expect(headers.get("X-Masar-Signature")).toBe(signCrmBody(target.secret, timestamp, body));
  received.push(JSON.parse(body) as Received);
  return Promise.resolve(new Response(null, { status }));
};
const run = () => runCrmDispatch({ db, target, fetchImpl: receiver, clock: () => now });
const later = (minutes: number) => {
  now = new Date(now.getTime() + minutes * 60_000);
};

async function paidOrder(): Promise<string> {
  const { orderId } = unwrap(await createOrder(db, orderInput(slug, PRICE, { now })));
  const payment = {
    provider: TEST_PROVIDER,
    providerPaymentId: `tp_${orderId}`,
    amountMinor: PRICE,
    currency: "SAR",
  };
  unwrap(await markOrderPaid(db, { orderId, payment, actor: "provider", now }));
  return orderId;
}

beforeAll(() => {
  db = createDb(testDatabaseUrl());
});
beforeEach(async () => {
  await resetCommerceTables(db);
  clubId = await createTestClub(db);
  slug = (await createPlan(db, clubId, { priceMinor: PRICE, durationMonths: 3 })).slug;
  received = [];
  status = 200;
  now = new Date();
});
afterAll(async () => {
  await resetCommerceTables(db);
  await db.$disconnect();
});

describe("إرسال الأحداث إلى نظام علاقات العملاء", () => {
  it("استفسار وطلب مدفوع يصلان مرة واحدة، والطلب بمدة الموقع", async () => {
    await storeContactLead(db, {
      clubId,
      name: "سارة",
      mobile: "+966551234567",
      locale: "ar",
      interest: "rehab",
      message: "متى يفتح النادي؟",
      now,
    });
    const orderId = await paidOrder();
    expect(await run()).toMatchObject({ queued: 2, sent: 2, retry: 0 });
    later(5);
    expect(await run()).toMatchObject({ queued: 0, sent: 0 });
    const order = received.find((item) => item.event === "order.paid");
    expect(order?.data).toMatchObject({ orderId, totalMinor: PRICE, currency: "SAR" });
    const { startsOn, endsOn } = await db.membership.findUniqueOrThrow({ where: { orderId } });
    if (startsOn === null || endsOn === null) {
      throw new Error("اشتراك بلا مدة");
    }
    // النهاية عندنا غير مشمولة، والمرسَل آخر يوم مشمول
    const lastDay = new Date(endsOn.getTime() - 86_400_000);
    expect(order?.data.membership).toMatchObject({
      startsOn: startsOn.toISOString().slice(0, 10),
      endsOn: lastDay.toISOString().slice(0, 10),
      carriedDays: 0,
    });
    expect(received.find((item) => item.event === "lead.created")?.data).toMatchObject({
      kind: "contact",
      name: "سارة",
      message: "متى يفتح النادي؟",
    });
  });

  it("الفشل يُعاد بمعرّف الحدث نفسه، والمرفوض ينتظر أمرًا يدويًا", async () => {
    await paidOrder();
    status = 500;
    expect(await run()).toMatchObject({ retry: 1 });
    expect(await run()).toMatchObject({ retry: 0, sent: 0 });
    later(1);
    status = 400;
    expect(await run()).toMatchObject({ review: 1 });
    status = 200;
    later(1);
    expect(await run()).toMatchObject({ sent: 0 });
    expect(await requeueCrmReview(db, now)).toBe(1);
    expect(await run()).toMatchObject({ sent: 1 });
    expect(new Set(received.map((item) => item.id)).size).toBe(1);
  });

  it("طلب غير مدفوع لا يُرسل، وعكس الدفع يصل بعد حدثه", async () => {
    unwrap(await createOrder(db, orderInput(slug, PRICE, { now })));
    expect(await run()).toMatchObject({ queued: 0 });
    await resetCommerceTables(db);
    clubId = await createTestClub(db);
    slug = (await createPlan(db, clubId, { priceMinor: PRICE, durationMonths: 3 })).slug;
    const orderId = await paidOrder();
    await db.paymentIncident.create({
      data: { clubId, orderId, kind: "provider_reversed", data: {}, openedAt: now },
    });
    expect(await run()).toMatchObject({ queued: 2, sent: 2 });
    expect(received.map((item) => item.event)).toEqual(["order.paid", "order.reversed"]);
  });
});
