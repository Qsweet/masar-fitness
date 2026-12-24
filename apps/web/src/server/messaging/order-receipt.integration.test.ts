import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import {
  createDb,
  createOrder,
  listUndeliveredMessages,
  markOrderPaid,
  sweepOrderReceipts,
  type Db,
} from "@masar/db";
import type * as MasarDb from "@masar/db";
import {
  analyzeTable,
  createPlan,
  createTestClub,
  orderInput,
  resetCommerceTables,
  TEST_PROVIDER,
  testBuyer,
  testDatabaseUrl,
  testPhone,
  unwrap,
} from "@masar/db/test-support";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * الإيصال من التسوية إلى البوابة على قاعدة حقيقية وبوابة HTTP محلية (ENG-040، EA-106): الناقل حقيقي، فالمهلة
 * والرفض وانقطاع الاتصال تأتي من الشبكة. لا مزوّد حقيقي.
 */
const PLAN_PRICE = 90_000;
const CONCURRENT_CALLERS = 8;
const DISPATCHERS = 4;
const RETRY_MINUTES = [1, 5, 30, 120, 720];
const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;
/** اختبار ينتظر مهلة البوابة الحقيقية (5 ثوانٍ)، وهي حد Vitest الافتراضي نفسه. */
const GATEWAY_TIMEOUT_TEST_MS = 20_000;

interface GatewayMessage {
  readonly phone: string;
  readonly text: string;
  readonly kind: string;
}

let db: Db;
let clubId = "";
let planSlug = "";
let phone = 100;
let gateway: Server;
let gatewayUrl = "";
const inbox: GatewayMessage[] = [];
/** رد البوابة: رمز، أو `silent` (تستلم ولا ترد). */
let reply: number | "silent" = 200;
const recording = vi.hoisted(() => ({
  broken: false,
  /** يجري بين الإرسال وتسجيل نتيجته. */
  beforeFinish: (): Promise<void> => Promise.resolve(),
}));

vi.mock("@/server/db", () => ({ getDb: () => db }));
vi.mock("@masar/db", async (load) => {
  const actual = await load<typeof MasarDb>();
  return {
    ...actual,
    finishOrderReceipt: async (...args: Parameters<typeof actual.finishOrderReceipt>) => {
      if (recording.broken) {
        throw new Error("database gone");
      }
      await recording.beforeFinish();
      return actual.finishOrderReceipt(...args);
    },
  };
});

const { dispatchOrderReceiptIfNeeded, runReceiptDispatch } = await import("./order-receipt");

/** طلب سوّاه المحرك، كما تسوّيه المطابقة الدورية: لا أحد نادى مرسِل الإيصال. */
async function paidOrder(now = new Date()): Promise<string> {
  phone += 1;
  const input = orderInput(planSlug, PLAN_PRICE, { buyer: testBuyer(testPhone(phone)), now });
  const { orderId } = unwrap(await createOrder(db, input));
  const payment = {
    provider: TEST_PROVIDER,
    providerPaymentId: `tp_${orderId}`,
    amountMinor: PLAN_PRICE,
    currency: "SAR",
  };
  unwrap(await markOrderPaid(db, { orderId, payment, actor: "provider", now }));
  return orderId;
}

const receipt = (orderId: string) => db.orderReceipt.findUniqueOrThrow({ where: { orderId } });
const sentRows = (id: string) =>
  db.auditLog.findMany({
    where: { entityType: "order", entityId: id, action: "order.receipt_sent" },
  });

async function makeDue(orderId: string): Promise<void> {
  await db.orderReceipt.update({ where: { orderId }, data: { nextAttemptAt: new Date(0) } });
}

beforeAll(async () => {
  db = createDb(testDatabaseUrl());
  await resetCommerceTables(db);
  clubId = await createTestClub(db);
  planSlug = (await createPlan(db, clubId, { priceMinor: PLAN_PRICE, durationMonths: 1 })).slug;
  gateway = createServer((request, response) => {
    let body = "";
    request.on("data", (chunk: Buffer) => (body += chunk.toString()));
    request.on("end", () => {
      inbox.push(JSON.parse(body) as GatewayMessage);
      if (reply !== "silent") response.writeHead(reply).end();
    });
  });
  await new Promise<void>((resolve) => gateway.listen(0, "127.0.0.1", resolve));
  gatewayUrl = `http://127.0.0.1:${String((gateway.address() as AddressInfo).port)}/send`;
});

beforeEach(async () => {
  await db.$executeRaw`TRUNCATE order_receipts`;
  inbox.length = 0;
  reply = 200;
  recording.broken = false;
  recording.beforeFinish = () => Promise.resolve();
  vi.stubEnv("MESSAGING_WEBHOOK_URL", gatewayUrl);
});

afterAll(async () => {
  vi.unstubAllEnvs();
  gateway.closeAllConnections();
  gateway.close();
  await resetCommerceTables(db);
  await db.$disconnect();
});

describe("إيصال كل طلب مدفوع", () => {
  it("تسوية بلا نداء للمرسِل (المطابقة الدورية): المؤقت يرسل الإيصال مرة واحدة", async () => {
    const orderId = await paidOrder();
    expect(await receipt(orderId)).toMatchObject({ state: "pending", attempts: 0 });
    expect(await runReceiptDispatch()).toMatchObject({ configured: true, sent: 1, review: 0 });
    expect(await runReceiptDispatch()).toMatchObject({ sent: 0 });
    expect(inbox).toHaveLength(1);
    expect(inbox[0]).toMatchObject({ phone: testPhone(phone), kind: "order_receipt" });
    expect(inbox[0]?.text).toContain(process.env.SITE_URL ?? "");
    const rows = await sentRows(orderId);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      actor: "system",
      data: { source: "messaging", channel: "webhook" },
    });
  });

  it("نداءات متزامنة من التسوية ومن دورات المؤقت: رسالة واحدة", async () => {
    const orderId = await paidOrder();
    await Promise.all([
      ...Array.from({ length: CONCURRENT_CALLERS }, () => dispatchOrderReceiptIfNeeded(orderId)),
      ...Array.from({ length: DISPATCHERS }, () => runReceiptDispatch()),
    ]);
    expect(inbox).toHaveLength(1);
    expect(await sentRows(orderId)).toHaveLength(1);
  });

  it("دورات متزامنة على عدة طلبات: كل طلب رسالة واحدة", async () => {
    const orders = [await paidOrder(), await paidOrder(), await paidOrder()];
    await Promise.all(Array.from({ length: DISPATCHERS }, () => runReceiptDispatch()));
    expect(inbox).toHaveLength(orders.length);
    expect(new Set(inbox.map((message) => message.phone)).size).toBe(orders.length);
  });

  it("إحصاءات الجدول قديمة (ENG-093): كل إيصال يُرسل في الدورة، ولا صف محجوز بلا عامل", async () => {
    const orders = [await paidOrder()];
    await analyzeTable(db, "order_receipts");
    orders.push(await paidOrder(), await paidOrder(), await paidOrder());
    expect(await runReceiptDispatch()).toMatchObject({ sent: orders.length, review: 0 });
    expect(await db.orderReceipt.count({ where: { state: "sending" } })).toBe(0);
  });
});

describe("فشل الإرسال", () => {
  it(
    "مهلة بلا رد: لا يُعاد آليًا من أي طريق، ويظهر للموظف",
    async () => {
      const orderId = await paidOrder();
      reply = "silent";
      await dispatchOrderReceiptIfNeeded(orderId);
      reply = 200;
      await makeDue(orderId);
      await dispatchOrderReceiptIfNeeded(orderId);
      await runReceiptDispatch();
      expect(inbox).toHaveLength(1);
      expect(await receipt(orderId)).toMatchObject({ state: "review", lastReason: "timeout" });
      expect(await sentRows(orderId)).toHaveLength(0);
      const undelivered = await listUndeliveredMessages(db, clubId, new Date(0), 5);
      expect(undelivered).toMatchObject({ total: 1, orders: [{ orderId }] });
    },
    GATEWAY_TIMEOUT_TEST_MS,
  );

  it("502 بعد تسليم الرسالة: رسالة واحدة ومراجعة، لا إعادة", async () => {
    const orderId = await paidOrder();
    reply = 502;
    expect(await runReceiptDispatch()).toMatchObject({ retry: 0, review: 1 });
    reply = 200;
    await makeDue(orderId);
    await runReceiptDispatch();
    expect(inbox).toHaveLength(1);
    expect(await receipt(orderId)).toMatchObject({ state: "review", lastReason: "http_502" });
  });

  it("انقضى الحجز أثناء الإرسال: الملخص لا يقول «أُرسلت» والصف في المراجعة", async () => {
    const orderId = await paidOrder();
    recording.beforeFinish = async () => {
      await sweepOrderReceipts(db, new Date(Date.now() + DAY_MS / 2));
    };
    expect(await runReceiptDispatch()).toMatchObject({ sent: 0, expired: 1 });
    expect(inbox).toHaveLength(1);
    expect(await receipt(orderId)).toMatchObject({ state: "review", lastReason: "interrupted" });
    expect(await sentRows(orderId)).toHaveLength(0);
  });

  it("رفض صريح: يُعاد بالمواعيد نفسها حتى ينجح مرة", async () => {
    const orderId = await paidOrder();
    reply = 429;
    await dispatchOrderReceiptIfNeeded(orderId);
    const failed = await receipt(orderId);
    expect(failed).toMatchObject({ state: "pending", attempts: 1, lastStatus: 429 });
    // قبل موعد الإعادة: تحديث صفحة العودة لا يرسل
    await dispatchOrderReceiptIfNeeded(orderId);
    expect(inbox).toHaveLength(1);
    reply = 200;
    await makeDue(orderId);
    await runReceiptDispatch();
    await runReceiptDispatch();
    expect(inbox).toHaveLength(2);
    expect(await receipt(orderId)).toMatchObject({ state: "sent", attempts: 2, lastReason: null });
  });

  it("منفذ مغلق ست مرات: تأخير متصاعد ثم مراجعة بلا محاولة سابعة", async () => {
    const orderId = await paidOrder();
    const closed = createServer();
    await new Promise<void>((resolve) => closed.listen(0, "127.0.0.1", resolve));
    const { port } = closed.address() as AddressInfo;
    await new Promise((resolve) => closed.close(resolve));
    vi.stubEnv("MESSAGING_WEBHOOK_URL", `http://127.0.0.1:${String(port)}/send`);
    for (const minutes of RETRY_MINUTES) {
      expect(await runReceiptDispatch()).toMatchObject({ retry: 1, review: 0 });
      const row = await receipt(orderId);
      const wait = row.nextAttemptAt.getTime() - row.updatedAt.getTime();
      expect(wait / MINUTE_MS).toBe(minutes);
      await makeDue(orderId);
    }
    expect(await runReceiptDispatch()).toMatchObject({ retry: 0, review: 1 });
    expect(await receipt(orderId)).toMatchObject({
      state: "review",
      attempts: 6,
      lastReason: "ECONNREFUSED",
    });
    await makeDue(orderId);
    expect(await runReceiptDispatch()).toMatchObject({ sent: 0, retry: 0, review: 0 });
  });

  it("أُرسل ثم تعطل التسجيل: لا يُرسل ثانية، وبعد المهلة إلى المراجعة", async () => {
    const orderId = await paidOrder();
    recording.broken = true;
    await expect(dispatchOrderReceiptIfNeeded(orderId)).rejects.toThrow("database gone");
    recording.broken = false;
    expect((await receipt(orderId)).state).toBe("sending");
    await runReceiptDispatch();
    expect(inbox).toHaveLength(1);
    await db.orderReceipt.update({ where: { orderId }, data: { attemptedAt: new Date(0) } });
    expect(await runReceiptDispatch()).toMatchObject({ sent: 0, review: 1 });
    expect(inbox).toHaveLength(1);
    expect(await receipt(orderId)).toMatchObject({ state: "review", lastReason: "interrupted" });
  });
});

describe("ما لا يُرسل", () => {
  it("بلا بوابة: ينتظر بلا محاولة محسوبة، وبعد يوم إلى المراجعة لا إلى العميل", async () => {
    const orderId = await paidOrder();
    vi.stubEnv("MESSAGING_WEBHOOK_URL", "");
    vi.stubEnv("SITE_INDEXABLE", "true");
    vi.stubEnv("SITE_URL", "https://shop.example.test");
    vi.resetModules();
    const fresh = await import("./order-receipt");
    await fresh.dispatchOrderReceiptIfNeeded(orderId);
    expect(await fresh.runReceiptDispatch()).toMatchObject({ configured: false, sent: 0 });
    expect(await receipt(orderId)).toMatchObject({ state: "pending", attempts: 0 });
    await db.orderReceipt.update({
      where: { orderId },
      data: { createdAt: new Date(Date.now() - DAY_MS - MINUTE_MS) },
    });
    vi.stubEnv("MESSAGING_WEBHOOK_URL", gatewayUrl);
    expect(await runReceiptDispatch()).toMatchObject({ sent: 0, review: 1 });
    expect(await receipt(orderId)).toMatchObject({ state: "review", lastReason: "too_old" });
    expect(inbox).toHaveLength(0);
  });

  it("أرسلته صورة أقدم وسجّلته في التدقيق (تراجع ثم تقدّم): يُغلق بلا رسالة ثانية", async () => {
    const orderId = await paidOrder();
    await db.auditLog.create({
      data: {
        clubId,
        entityType: "order",
        entityId: orderId,
        action: "order.receipt_sent",
        actor: "system",
        data: { source: "messaging" },
        createdAt: new Date(),
      },
    });
    await dispatchOrderReceiptIfNeeded(orderId);
    await runReceiptDispatch();
    expect(inbox).toHaveLength(0);
    expect((await receipt(orderId)).state).toBe("sent");
  });

  it("طلب بلا صف (دُفع قبل الترحيل أو يدويًا): لا رسالة", async () => {
    const orderId = await paidOrder();
    await db.orderReceipt.delete({ where: { orderId } });
    await dispatchOrderReceiptIfNeeded(orderId);
    expect(inbox).toHaveLength(0);
  });
});
