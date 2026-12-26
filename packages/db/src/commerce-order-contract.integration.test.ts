import { createHash } from "node:crypto";
import { parseBuyerName, type SignedContract } from "@masar/domain";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, type Db } from "./client";
import {
  createOrder,
  findOrderContract,
  findReplayedOrder,
  listOrderContracts,
  markOrderPaid,
} from "./commerce";
import { readCrmPayload } from "./crm";
import { getOrderDetail } from "./orders-admin";
import {
  createPlan,
  createTestClub,
  orderInput,
  resetCommerceTables,
  testBuyer,
  testDatabaseUrl,
  testPhone,
  unwrap,
  type TestProduct,
} from "./test-support";

/** توقيع العقد مع الطلب (القرار 183): دليل يُكتب في معاملة الطلب ولا يتغير بعدها. نصوص اختبار لا عقد فعلي. */
const PRICE = 100_000;
const NOW = new Date("2027-01-08T09:30:00.000Z");
const PAID_AT = new Date("2027-01-08T09:35:00.000Z");
const digest = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");

function signed(text: string, signature = "سارة العتيبي"): SignedContract {
  const content = JSON.stringify(["2027-01-01", ["", ""], [["قسم", "", text, ""]]]);
  const signerName = unwrap(parseBuyerName(signature));
  return { brand: "club", content, version: digest(content), signerName };
}

const FIRST = signed("نص تجريبي أول");
const SECOND = signed("نص تجريبي ثانٍ");

let db: Db;
let clubId: string;
let plan: TestProduct;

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

const input = (index: number) =>
  orderInput(plan.slug, PRICE, { buyer: testBuyer(testPhone(index)), now: NOW });

describe("العقد الموقّع مع الطلب", () => {
  it("يُحفظ النص بحرفه ونسخته والاسم ووقت الطلب، ويظهر في تفصيل اللوحة", async () => {
    const { orderId } = unwrap(await createOrder(db, { ...input(1), contract: FIRST }));
    expect(await findOrderContract(db, orderId)).toEqual({ orderId, ...FIRST, signedAt: NOW });
    const detail = await getOrderDetail(db, clubId, orderId, NOW);
    expect(detail?.contract).toEqual({ signerName: FIRST.signerName, signedAt: NOW });
  });

  it("بلا عقد منشور: لا صف، كطلب أنشأته النسخة السابقة", async () => {
    const { orderId } = unwrap(await createOrder(db, input(2)));
    expect(await findOrderContract(db, orderId)).toBeNull();
    expect((await getOrderDetail(db, clubId, orderId, NOW))?.contract).toBeNull();
  });

  it("إعادة بالمفتاح نفسه بعد تغيّر العقد والاسم: الطلب الأول وتوقيعه كما خُتم", async () => {
    const request = { ...input(3), contract: FIRST };
    const first = unwrap(await createOrder(db, request));
    const again = unwrap(
      await createOrder(db, { ...request, contract: { ...SECOND, signerName: FIRST.signerName } }),
    );
    expect(again).toMatchObject({ orderId: first.orderId, replayed: true });
    expect((await findOrderContract(db, first.orderId))?.version).toBe(FIRST.version);
    expect(await db.contractText.count({ where: { version: SECOND.version } })).toBe(0);
  });

  it("إعادة بالمفتاح نفسه باسم موقّع آخر: تعارض بلا كتابة، والأول كما خُتم", async () => {
    const request = { ...input(12), contract: signed("نص تجريبي أول", "سارة العتيي") };
    const { orderId } = unwrap(await createOrder(db, request));
    const corrected = { ...request, contract: FIRST };
    const again = await createOrder(db, corrected);
    expect(again.ok ? null : again.error.reason).toBe("order.idempotency_key_reused");
    expect(await findReplayedOrder(db, corrected)).toBeNull();
    const unsigned = { ...input(12), idempotencyKey: request.idempotencyKey };
    expect(await findReplayedOrder(db, unsigned, "سارة")).toBeNull();
    expect((await findReplayedOrder(db, unsigned, " سارة  العتيي "))?.orderId).toBe(orderId);
    expect((await findOrderContract(db, orderId))?.signerName).toBe("سارة العتيي");
  });

  it("إرسالان متزامنان بالمفتاح نفسه: طلب واحد وتوقيع واحد", async () => {
    const request = { ...input(4), contract: FIRST };
    const [one, two] = await Promise.all([createOrder(db, request), createOrder(db, request)]);
    const ids = [unwrap(one).orderId, unwrap(two).orderId];
    expect(new Set(ids).size).toBe(1);
    expect(await listOrderContracts(db, ids)).toHaveLength(1);
  });

  it("طلبان متزامنان على نسخة جديدة يحفظان نصها مرة، وطلب رُفض لا يترك شيئًا", async () => {
    const fresh = signed("نص تجريبي ثالث");
    const both = await Promise.all(
      [5, 6].map((index) => createOrder(db, { ...input(index), contract: fresh })),
    );
    expect(both.every((result) => result.ok)).toBe(true);
    expect(await db.contractText.count({ where: { version: fresh.version } })).toBe(1);
    const refused = await createOrder(db, {
      ...input(7),
      quotedTotalMinor: PRICE - 1,
      contract: SECOND,
    });
    expect(refused.ok).toBe(false);
    expect(await db.contractText.count({ where: { version: SECOND.version } })).toBe(0);
  });
});

describe("القاعدة تحمي الدليل", () => {
  it("لا تعديل ولا حذف لتوقيع ولا لنصه", async () => {
    const { orderId } = unwrap(await createOrder(db, { ...input(8), contract: FIRST }));
    const attempts = [
      () => db.$executeRaw`UPDATE order_contracts SET signer_name = 'غيره'
        WHERE order_id = ${orderId}::uuid`,
      () => db.$executeRaw`DELETE FROM order_contracts WHERE order_id = ${orderId}::uuid`,
      () =>
        db.$executeRaw`UPDATE contract_texts SET content = 'x' WHERE version = ${FIRST.version}`,
      () => db.$executeRaw`DELETE FROM contract_texts WHERE version = ${FIRST.version}`,
    ];
    for (const attempt of attempts) {
      await expect(attempt()).rejects.toThrow(/immutable/u);
    }
    expect((await findOrderContract(db, orderId))?.content).toBe(FIRST.content);
  });

  it("نص ببصمة غيره، أو علامة مجهولة، أو توقيع ثانٍ للطلب: مرفوض", async () => {
    await expect(
      db.contractText.create({
        data: { version: "a".repeat(64), content: "نص", createdAt: NOW },
      }),
    ).rejects.toThrow(/contract_texts_version_is_digest/u);
    const bare = unwrap(await createOrder(db, input(9)));
    const row = {
      orderId: bare.orderId,
      contractVersion: FIRST.version,
      signerName: "سارة العتيبي",
      signedAt: NOW,
    };
    await expect(db.orderContract.create({ data: { ...row, brand: "other" } })).rejects.toThrow(
      /order_contracts_brand_known/u,
    );
    await db.orderContract.create({ data: { ...row, brand: "club" } });
    await expect(db.orderContract.create({ data: { ...row, brand: "club" } })).rejects.toThrow();
  });
});

describe("حدث الدفع لنظام علاقات العملاء", () => {
  async function paidPayload(index: number, contract?: SignedContract) {
    const { orderId } = unwrap(
      await createOrder(db, { ...input(index), ...(contract && { contract }) }),
    );
    const payment = {
      provider: "test",
      providerPaymentId: orderId,
      amountMinor: PRICE,
      currency: "SAR",
    };
    unwrap(await markOrderPaid(db, { orderId, payment, now: PAID_AT, actor: "provider" }));
    return readCrmPayload(db, { event: "order.paid", entityId: orderId });
  }

  it("الموقّع يحمل النسخة والاسم والوقت بلا نص العقد، وغيره بلا الحقل أصلًا", async () => {
    const payload = await paidPayload(10, FIRST);
    expect(payload).toMatchObject({
      contract: {
        version: FIRST.version,
        signerName: FIRST.signerName,
        signedAt: NOW.toISOString(),
      },
    });
    expect(JSON.stringify(payload)).not.toContain("نص تجريبي");
    expect(await paidPayload(11)).not.toHaveProperty("contract");
  });
});
