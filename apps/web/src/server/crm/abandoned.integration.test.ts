import { createDb, createOrder, markOrderPaid, type Db } from "@masar/db";
import {
  createPlan,
  createServiceProduct,
  createTestClub,
  orderInput,
  resetCommerceTables,
  TEST_PROVIDER,
  testBuyer,
  testDatabaseUrl,
  testPhone,
  unwrap,
} from "@masar/db/test-support";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { runCrmDispatch } from "./dispatch";

/** الطلب الذي لم يُدفع إلى نظام العملاء (القرار 211) على قاعدة حقيقية. المستقبِل وهمي. */
const PRICE = 90_000;
const DAY = 1440;
const START = new Date("2027-01-10T07:00:00Z");
const target = { url: "https://crm.invalid/website_hook.php", secret: "s".repeat(40) };

interface Received {
  readonly event: string;
  readonly data: Record<string, unknown>;
}

let db: Db;
let clubId = "";
let slug = "";
let status = 200;
let received: Received[] = [];

const at = (minutes: number) => new Date(START.getTime() + minutes * 60_000);
const run = (minutes: number) =>
  runCrmDispatch({
    db,
    target,
    fetchImpl: (_url, init) => {
      received.push(JSON.parse(init?.body as string) as Received);
      return Promise.resolve(new Response(null, { status }));
    },
    clock: () => at(minutes),
  });

async function order(minutes: number, phone = 1): Promise<string> {
  const input = orderInput(slug, PRICE, { buyer: testBuyer(testPhone(phone)), now: at(minutes) });
  return unwrap(await createOrder(db, input)).orderId;
}

async function pay(orderId: string, minutes: number): Promise<void> {
  const payment = {
    provider: TEST_PROVIDER,
    providerPaymentId: `tp_${orderId}`,
    amountMinor: PRICE,
    currency: "SAR",
  };
  unwrap(await markOrderPaid(db, { orderId, payment, actor: "provider", now: at(minutes) }));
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
});
afterAll(async () => {
  await resetCommerceTables(db);
  await db.$disconnect();
});

describe("طلب لم يُدفع", () => {
  it("داخل مهلته لا يُرسل، وبعدها يصل مرة بلا رمز الطلب العام", async () => {
    const orderId = await order(0);
    const saved = await db.order.findUniqueOrThrow({ where: { id: orderId } });
    const window = (saved.expiresAt.getTime() - START.getTime()) / 60_000;
    expect(window).toBeGreaterThan(1);
    expect(await run(window - 1)).toMatchObject({ queued: 0 });
    expect(await run(window)).toMatchObject({ queued: 1, sent: 1 });
    expect(await run(window + 5)).toMatchObject({ queued: 0, sent: 0 });
    expect(received).toHaveLength(1);
    expect(received[0]).toMatchObject({
      event: "order.abandoned",
      data: { orderId, totalMinor: PRICE, mobile: saved.customerPhoneE164, paymentTried: false },
    });
    expect(JSON.stringify(received)).not.toContain(saved.publicToken);
  });

  it("محاولات العميل المتتالية حدث واحد: الأخيرة وحدها، ولا ثانٍ في اليوم نفسه", async () => {
    await order(0);
    const last = await order(100);
    expect(await run(400)).toMatchObject({ queued: 1, sent: 1 });
    expect(received[0]?.data.orderId).toBe(last);
    await order(500);
    expect(await run(800)).toMatchObject({ queued: 0 });
    await order(500, 2);
    expect(await run(800)).toMatchObject({ queued: 1 });
  });

  it("من اشترى بطلب آخر لا يُرسل طلبه الأول، ولو كان حدثه في الطابور", async () => {
    await order(0);
    await pay(await order(100), 101);
    await run(400);
    expect(received.map((item) => item.event)).toEqual(["order.paid"]);
    status = 500;
    await order(400, 2);
    expect(await run(700)).toMatchObject({ queued: 1, retry: 1 });
    // العميل نفسه عاد واشترى قبل أن تنجح الإعادة
    await pay(await order(701, 2), 702);
    status = 200;
    expect(await run(703)).toMatchObject({ skipped: 1 });
  });

  it("وصل ماله ولم يُحسم: لا يقال إنه لم يدفع، ولا يُلاحَق على طلب أقدم", async () => {
    await order(0);
    const held = await order(100);
    await db.paymentIncident.create({
      data: {
        clubId,
        orderId: held,
        kind: "late_payment_not_payable",
        data: {},
        openedAt: at(200),
      },
    });
    await run(400);
    expect(received.map((item) => item.event)).toEqual(["order.incident"]);
    // الحادثة فُتحت بعد إدراج الحدث وقبل إعادة إرساله
    status = 500;
    const queued = await order(400, 2);
    expect(await run(700)).toMatchObject({ queued: 1, retry: 1 });
    await db.paymentIncident.create({
      data: { clubId, orderId: queued, kind: "amount_mismatch", data: {}, openedAt: at(701) },
    });
    status = 200;
    expect(await run(702)).toMatchObject({ skipped: 1 });
  });

  it("دفعة علقت ثم انتهت بلا مال: يُتابَع صاحبها", async () => {
    const orderId = await order(0);
    await db.paymentIncident.create({
      data: { clubId, orderId, kind: "stuck_pending", data: {}, openedAt: at(100) },
    });
    expect(await run(400)).toMatchObject({ queued: 1, sent: 1 });
  });

  it("عاد وبدأ طلبًا جديدًا قبل الإعادة: يُتخطى الأول ويُتابَع الجديد وحده", async () => {
    await order(0);
    status = 500;
    expect(await run(200)).toMatchObject({ retry: 1 });
    await order(201);
    status = 200;
    expect(await run(203)).toMatchObject({ skipped: 1, sent: 0 });
  });

  it("القديم لا يُرسل عند أول تشغيل، وما تأخر إرساله أيامًا يُتخطى", async () => {
    await order(0);
    expect(await run(3 * DAY)).toMatchObject({ queued: 0 });
    await order(4 * DAY, 2);
    status = 500;
    expect(await run(4 * DAY + 200)).toMatchObject({ retry: 1 });
    status = 200;
    expect(await run(8 * DAY)).toMatchObject({ skipped: 1, sent: 0 });
  });

  it("الخدمة الخاصة لا تخرج، والسباحة تخرج", async () => {
    const terms = {
      package: { kind: "sessions", sessions: 8 },
      validityDays: 45,
      sessionMinutes: 45,
    } as const;
    for (const [phone, category] of [
      [1, "rehab"],
      [2, "swimming"],
    ] as const) {
      const offer = { ...terms, category, private: category === "rehab" };
      const service = await createServiceProduct(db, clubId, PRICE, offer);
      const buyer = testBuyer(testPhone(phone));
      const input = orderInput(service.slug, PRICE, { buyer, now: START, allowService: true });
      unwrap(await createOrder(db, input));
    }
    expect(await run(200)).toMatchObject({ queued: 1, sent: 1 });
    expect(received[0]?.data.mobile).toBe("+966500000002");
  });
});
