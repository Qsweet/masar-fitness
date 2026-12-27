import { createHash, randomUUID } from "node:crypto";
import { parseBuyerName, type SignedContract } from "@masar/domain";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createDb,
  createOrder,
  createPaymentAttempt,
  expireAllDueOrders,
  findOrderContract,
  findReplayedOrder,
  markOrderPaid,
  type CreateOrderInput,
  type Db,
} from "./index";
import {
  createPlan,
  createTestClub,
  newPublicToken,
  openTestAttempt,
  orderInput,
  resetCommerceTables,
  TEST_MIN_PAYMENT_MINUTES,
  TEST_NOW,
  TEST_PROVIDER,
  testBuyer,
  testDatabaseUrl,
  testPhone,
  unwrap,
  type TestProduct,
} from "./test-support";

/**
 * نموذج طلبه قائم عاد بتوقيع آخر (القرار 183): لا طلب ثانيًا لمدفوع ولا لما يُدفع الآن، والقرار تحت القفل الذي يأخذه
 * بدء الدفع. نص اختبار لا عقد فعلي.
 */
const PRICE = 100_000;
const HOUR_MS = 3_600_000;
const HOLD_MS = 300;
const SIGNED_NAME = "ساره العتيبي";
const OTHER_NAME = "سارة العتيبي";
const CONFLICT = "order.idempotency_key_reused";

let db: Db;
let clubId: string;
let plan: TestProduct;
let phone = 0;

function signed(name: string): SignedContract {
  const content = JSON.stringify(["2027-01-01", ["", ""], [["قسم", "", "نص تجريبي", ""]]]);
  const version = createHash("sha256").update(content, "utf8").digest("hex");
  return { brand: "club", content, version, signerName: unwrap(parseBuyerName(name)) };
}

beforeAll(async () => {
  db = createDb(testDatabaseUrl());
  await resetCommerceTables(db);
  clubId = await createTestClub(db);
  plan = await createPlan(db, clubId, { priceMinor: PRICE, durationMonths: 1 });
});

afterAll(async () => {
  await resetCommerceTables(db);
  await db.$disconnect();
});

function request(): CreateOrderInput {
  phone += 1;
  const buyer = testBuyer(testPhone(phone));
  return orderInput(plan.slug, PRICE, { buyer, contract: signed(SIGNED_NAME) });
}

const renamed = (input: CreateOrderInput) => ({ ...input, contract: signed(OTHER_NAME) });
/** ما يرسله النموذج بعد الرفض: مفتاح جديد ومعه السابق. */
const confirmed = (input: CreateOrderInput) => ({
  ...renamed(input),
  idempotencyKey: randomUUID(),
  publicToken: newPublicToken(),
  correctsKey: input.idempotencyKey,
});
const ordersOf = (input: CreateOrderInput) =>
  db.order.count({ where: { customerPhoneE164: input.buyer.mobile } });

async function pay(orderId: string): Promise<void> {
  const payment = {
    provider: "test",
    providerPaymentId: orderId,
    amountMinor: PRICE,
    currency: "SAR",
  };
  unwrap(await markOrderPaid(db, { orderId, payment, now: TEST_NOW, actor: "provider" }));
}

async function expire(): Promise<void> {
  await expireAllDueOrders(db, { now: new Date(TEST_NOW.getTime() + HOUR_MS), limit: 50 });
}

async function cancel(orderId: string): Promise<void> {
  await db.$executeRaw`UPDATE orders SET status = 'cancelled', cancelled_at = ${TEST_NOW}
    WHERE id = ${orderId}::uuid`;
}

const nothing = () => Promise.resolve();

describe.each([
  ["معلّق بمحاولة حيّة", (orderId: string) => openTestAttempt(db, orderId), false],
  ["معلّق بلا محاولة", nothing, true],
  ["مدفوع", pay, false],
  ["منتهٍ", expire, true],
  ["ملغى", cancel, true],
] as const)("الطلب الأول %s", (_state, prepare, replaceable) => {
  async function first() {
    const input = request();
    const { orderId } = unwrap(await createOrder(db, input));
    await prepare(orderId);
    return { input, orderId };
  }

  it("الاسم نفسه: الطلب نفسه بلا تنبيه", async () => {
    const { input, orderId } = await first();
    const again = unwrap(await createOrder(db, input));
    expect(again).toMatchObject({ orderId, replayed: true });
    expect(again.firstSignatureKept).toBeUndefined();
    expect(await ordersOf(input)).toBe(1);
  });

  it("اسم آخر: بالمفتاح نفسه، وبلا موافقة مقبولة، وبمفتاح التأكيد الجديد", async () => {
    const { input, orderId } = await first();
    const kept = { orderId, replayed: true, firstSignatureKept: true };
    const again = await createOrder(db, renamed(input));
    const found = await findReplayedOrder(db, input, "سارة");
    if (replaceable) {
      expect(again.ok ? null : again.error.reason).toBe(CONFLICT);
      expect(found).toBeNull();
    } else {
      expect(unwrap(again)).toMatchObject(kept);
      expect(found).toMatchObject(kept);
    }
    expect(await ordersOf(input)).toBe(1);

    const next = unwrap(await createOrder(db, confirmed(input)));
    expect(next.firstSignatureKept).toBe(replaceable ? undefined : true);
    expect(await ordersOf(input)).toBe(replaceable ? 2 : 1);
    expect((await findOrderContract(db, next.orderId))?.signerName).toBe(
      replaceable ? OTHER_NAME : SIGNED_NAME,
    );
    expect((await findOrderContract(db, orderId))?.signerName).toBe(SIGNED_NAME);
  });
});

it("بيانات أخرى غير التوقيع مع طلب مدفوع: تعارض كما كان، بلا كشف الطلب", async () => {
  const input = request();
  await pay(unwrap(await createOrder(db, input)).orderId);
  const other = { ...renamed(input), buyer: testBuyer(testPhone(9_000)) };
  const again = await createOrder(db, other);
  expect(again.ok ? null : again.error.reason).toBe(CONFLICT);
  const next = unwrap(await createOrder(db, { ...confirmed(input), buyer: other.buyer }));
  expect(next.firstSignatureKept).toBeUndefined();
});

describe("التزامن", () => {
  it("إرسالان متزامنان باسمين: طلب واحد، وتأكيد الثاني بعد بدء دفع الأول يعود إليه", async () => {
    for (let round = 0; round < 5; round += 1) {
      const input = request();
      const both = await Promise.all([createOrder(db, input), createOrder(db, renamed(input))]);
      const [winner] = both.flatMap((result) => (result.ok ? [result.value] : []));
      const refused = both.flatMap((result) => (result.ok ? [] : [result.error.reason]));
      expect(refused).toEqual([CONFLICT]);
      expect(await ordersOf(input)).toBe(1);
      const orderId = winner?.orderId ?? "";
      await openTestAttempt(db, orderId);
      const again = unwrap(await createOrder(db, confirmed(input)));
      expect(again).toMatchObject({ orderId, firstSignatureKept: true });
      expect(await ordersOf(input)).toBe(1);
    }
  });

  it.each([
    ["المفتاح نفسه", renamed],
    ["مفتاح التأكيد", confirmed],
  ] as const)("محاولة دفع لم تُعتمد بعد: القرار (%s) ينتظر قفلها فيراها", async (_name, next) => {
    const input = request();
    const { orderId } = unwrap(await createOrder(db, input));
    let announce: () => void = () => undefined;
    const locked = new Promise<void>((resolve) => {
      announce = resolve;
    });
    const starting = db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id::text AS id FROM orders WHERE id = ${orderId}::uuid FOR UPDATE`;
      announce();
      await new Promise((resolve) => setTimeout(resolve, HOLD_MS));
      await tx.paymentAttempt.create({
        data: {
          clubId,
          orderId,
          provider: TEST_PROVIDER,
          providerMode: "test",
          amountMinor: PRICE,
          currency: "SAR",
          deadlineAt: new Date(TEST_NOW.getTime() + HOUR_MS / 4),
          createdAt: TEST_NOW,
          updatedAt: TEST_NOW,
        },
      });
    });
    await locked;
    const again = unwrap(await createOrder(db, next(input)));
    await starting;
    expect(again).toMatchObject({ orderId, firstSignatureKept: true });
    expect(await ordersOf(input)).toBe(1);
  });

  it("بدء الدفع والاسم الآخر معًا: محاولة واحدة، والتأكيد بعدهما لا ينشئ طلبًا", async () => {
    const input = request();
    const { orderId } = unwrap(await createOrder(db, input));
    const start = {
      orderId,
      provider: TEST_PROVIDER,
      providerMode: "test",
      minPaymentMinutes: TEST_MIN_PAYMENT_MINUTES,
      now: TEST_NOW,
    } as const;
    await Promise.all([createPaymentAttempt(db, start), createOrder(db, renamed(input))]);
    expect(unwrap(await createOrder(db, confirmed(input))).orderId).toBe(orderId);
    expect(await ordersOf(input)).toBe(1);
    expect(await db.paymentAttempt.count({ where: { orderId } })).toBe(1);
  });
});
