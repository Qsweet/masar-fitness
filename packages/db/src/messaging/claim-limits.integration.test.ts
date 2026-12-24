import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  claimDigitalDelivery,
  claimOrderReceipt,
  createOrder,
  markOrderPaid,
  type Db,
  type DigitalDeliveryClaim,
  type ReceiptClaim,
} from "../index";
import {
  createPlan,
  createTestClub,
  insertRawOrder,
  TEST_NOW,
  type TestProduct,
} from "../test-support/commerce-fixtures";
import {
  createDbClients,
  disconnectAll,
  orderInput,
  testBuyer,
  testPhone,
  unwrap,
} from "../test-support/commerce-orders";
import {
  createApprovedDigitalProgram,
  type ApprovedDigitalProgram,
} from "../test-support/digital-fixtures";
import { analyzeTable } from "../test-support/planner-stats";
import { resetCommerceTables } from "../test-support/reset-database";
import { enqueueOrderReceipt } from "./receipt-queue";

/**
 * الحجز صف واحد لا أكثر ولو كانت إحصاءات الجدول قديمة (ENG-093): ما حُجز فوق الواحد لا يعود للمستدعي، فلا
 * يُرسل، وينقله الكنس إلى المراجعة. والعمّال على اتصالات منفصلة لا يحجزون الصف نفسه.
 */
const PRICE = 49_900;
const QUEUED = 12;
const WORKERS = 4;
const MINUTE_MS = 60_000;
const LATER = new Date(TEST_NOW.getTime() + QUEUED * MINUTE_MS);
const TARGETS = ["activation"] as const;

let clients: Db[];
let db: Db;
let clubId: string;
let plan: TestProduct;
let digital: ApprovedDigitalProgram;

beforeAll(async () => {
  clients = createDbClients(WORKERS);
  const [first] = clients;
  if (first === undefined) throw new Error("no client");
  db = first;
  await resetCommerceTables(db);
  clubId = await createTestClub(db);
  plan = await createPlan(db, clubId, { priceMinor: PRICE, durationMonths: 1 });
  digital = await createApprovedDigitalProgram(db, clubId, PRICE);
});

beforeEach(async () => {
  await db.$executeRaw`TRUNCATE order_receipts, digital_delivery`;
});

afterAll(async () => {
  await resetCommerceTables(db);
  await disconnectAll(clients);
});

function dueAt(index: number): Date {
  return new Date(TEST_NOW.getTime() + index * MINUTE_MS);
}

/** إيصالات مستحقة بترتيب إدراجها، والإحصاءات من أول صف وحده. */
async function queueReceipts(): Promise<string[]> {
  const ids: string[] = [];
  for (let index = 0; index < QUEUED; index += 1) {
    const { orderId } = await insertRawOrder(db, { clubId, lines: [{ product: plan }] });
    const now = dueAt(index);
    await db.$transaction((tx) => enqueueOrderReceipt(tx, { orderId, clubId, now }));
    ids.push(orderId);
    if (index === 0) await analyzeTable(db, "order_receipts");
  }
  return ids;
}

async function paidProgram(index: number): Promise<string> {
  const input = orderInput(digital.program.slug, PRICE, {
    buyer: testBuyer(testPhone(index)),
    digital: { ...digital.checkout, email: `member${String(index)}@example.test` },
  });
  const { orderId } = unwrap(await createOrder(db, input));
  const payment = {
    provider: "test",
    providerPaymentId: orderId,
    amountMinor: PRICE,
    currency: "SAR",
  };
  unwrap(await markOrderPaid(db, { orderId, payment, now: TEST_NOW, actor: "provider" }));
  return orderId;
}

/** صفوف التفعيل وحدها، بالترتيب نفسه والإحصاءات نفسها. */
async function queueDeliveries(): Promise<string[]> {
  const ids: string[] = [];
  for (let index = 0; index < QUEUED; index += 1) {
    const orderId = await paidProgram(index);
    await db.digitalDelivery.deleteMany({ where: { orderId, target: { not: "activation" } } });
    const where = { orderId_target: { orderId, target: "activation" } };
    await db.digitalDelivery.update({ where, data: { nextAttemptAt: dueAt(index) } });
    ids.push(orderId);
  }
  // الصف الواحد ثم البقية: يُعاد الإدراج بعد ANALYZE على أولها
  const rows = await db.digitalDelivery.findMany({ orderBy: { nextAttemptAt: "asc" } });
  await db.$executeRaw`TRUNCATE digital_delivery`;
  await db.digitalDelivery.createMany({ data: rows.slice(0, 1) });
  await analyzeTable(db, "digital_delivery");
  await db.digitalDelivery.createMany({ data: rows.slice(1) });
  return ids;
}

type Claim = ReceiptClaim | DigitalDeliveryClaim;

/** عمّال متزامنون، كل واحد على مجمَّع اتصالاته، حتى يفرغ الطابور. */
async function drain(claimNext: (client: Db) => Promise<Claim | null>): Promise<Claim[]> {
  const perWorker = await Promise.all(
    clients.map(async (client) => {
      const claims: Claim[] = [];
      for (let claim = await claimNext(client); claim !== null; claim = await claimNext(client)) {
        claims.push(claim);
      }
      return claims;
    }),
  );
  return perWorker.flat();
}

const queues = [
  {
    name: "الإيصالات",
    queue: queueReceipts,
    claim: (client: Db): Promise<Claim | null> => claimOrderReceipt(client, LATER),
    sending: () => db.orderReceipt.count({ where: { state: "sending" } }),
    lock: (client: Pick<Db, "$queryRaw">, orderId: string) =>
      client.$queryRaw`SELECT 1 FROM order_receipts WHERE order_id = ${orderId}::uuid FOR UPDATE`,
  },
  {
    name: "تسليم يلا ستارت",
    queue: queueDeliveries,
    claim: (client: Db): Promise<Claim | null> => claimDigitalDelivery(client, TARGETS, LATER),
    sending: () => db.digitalDelivery.count({ where: { state: "sending" } }),
    lock: (client: Pick<Db, "$queryRaw">, orderId: string) =>
      client.$queryRaw`SELECT 1 FROM digital_delivery WHERE order_id = ${orderId}::uuid FOR UPDATE`,
  },
] as const;

describe.each(queues)("حجز $name", ({ queue, claim, sending, lock }) => {
  it("إحصاءات قديمة: صف واحد لكل حجز، الأقدم أولًا، والبقية تنتظر", async () => {
    const ids = await queue();
    expect((await claim(db))?.orderId).toBe(ids[0]);
    expect(await sending()).toBe(1);
    expect((await claim(db))?.orderId).toBe(ids[1]);
    expect(await sending()).toBe(2);
  });

  it("عمّال متزامنون: كل صف يُحجز مرة واحدة، وكل محجوز في يد عامل", async () => {
    const ids = await queue();
    const claims = await drain(claim);
    expect(claims.map((item) => item.orderId).sort()).toEqual([...ids].sort());
    expect(claims.every((item) => item.attempts === 1)).toBe(true);
    expect(new Set(claims.map((item) => item.claimToken)).size).toBe(QUEUED);
  });

  it("صف مقفول في معاملة أخرى يُتخطى بلا انتظار", async () => {
    const ids = await queue();
    const other = clients[1] ?? db;
    await other.$transaction(async (tx) => {
      await lock(tx, ids[0] ?? "");
      expect((await claim(db))?.orderId).toBe(ids[1]);
    });
    expect((await claim(db))?.orderId).toBe(ids[0]);
  });
});
