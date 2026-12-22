import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, createOrder, markOrderPaid, type Db } from "./index";
import {
  createDigitalProgram,
  createTestClub,
  createTestStaff,
  orderInput,
  resetCommerceTables,
  TEST_NOW,
  testDatabaseUrl,
  unwrap,
  type TestProduct,
} from "./test-support";

const PRICE = 49_900;
const DAYS = 42;
const MS_PER_DAY = 86_400_000;
const TERMS = "test-terms";

let db: Db;
let program: TestProduct;

beforeAll(async () => {
  db = createDb(testDatabaseUrl());
  await resetCommerceTables(db);
  const club = await createTestClub(db, { membershipStartRule: null });
  const reviewer = await createTestStaff(db, club, { role: "owner" });
  program = await createDigitalProgram(db, club, { priceMinor: PRICE });
  await db.digitalOffer.create({
    data: {
      versionId: program.versionId,
      accessDays: DAYS,
      termsVersion: TERMS,
      content: { sessions: [] },
      approvedAt: TEST_NOW,
      approvedById: reviewer.id,
    },
  });
});

afterAll(async () => {
  await resetCommerceTables(db);
  await db.$disconnect();
});

function purchase() {
  return orderInput(program.slug, PRICE, {
    digital: {
      versionId: program.versionId,
      email: "subscriber@example.test",
      termsVersion: TERMS,
    },
  });
}

describe("الشراء الرقمي", () => {
  it("يرفض مسار العضويات ويجدد عرضًا تغيّرت شروطه على السعر نفسه", async () => {
    const input = purchase();
    expect(await createOrder(db, { ...input, membershipOnly: true })).toMatchObject({
      ok: false,
      error: { reason: "cart.product_unavailable" },
    });
    expect(
      await createOrder(db, {
        ...input,
        digital: {
          versionId: program.versionId,
          email: "subscriber@example.test",
          termsVersion: "old",
        },
      }),
    ).toMatchObject({ ok: false, error: { reason: "cart.digital_offer_changed" } });
    expect(await db.digitalEnrollment.count()).toBe(0);
  });

  it("يثبت الحق مرة واحدة ويسجّل أعمال التكامل دون عضوية النادي", async () => {
    const input = purchase();
    const { orderId } = unwrap(await createOrder(db, input));
    expect(unwrap(await createOrder(db, input))).toMatchObject({ orderId, replayed: true });
    expect(await db.digitalEnrollment.findUniqueOrThrow({ where: { orderId } })).toMatchObject({
      versionId: program.versionId,
      grantedAt: null,
      expiresAt: null,
    });
    const paid = {
      orderId,
      now: TEST_NOW,
      actor: "provider" as const,
      payment: {
        provider: "test",
        providerPaymentId: orderId,
        amountMinor: PRICE,
        currency: "SAR",
      },
    };
    expect(
      await markOrderPaid(db, { ...paid, payment: { ...paid.payment, amountMinor: PRICE - 1 } }),
    ).toMatchObject({ ok: false });
    expect(await db.digitalDelivery.count({ where: { orderId } })).toBe(0);
    const raced = await Promise.all([markOrderPaid(db, paid), markOrderPaid(db, paid)]);
    expect(
      raced
        .map(unwrap)
        .map((result) => result.replayed)
        .sort(),
    ).toEqual([false, true]);
    expect(await db.digitalEnrollment.findUniqueOrThrow({ where: { orderId } })).toMatchObject({
      grantedAt: TEST_NOW,
      expiresAt: new Date(TEST_NOW.getTime() + DAYS * MS_PER_DAY),
    });
    expect(await db.membership.count({ where: { orderId } })).toBe(0);
    expect(await db.digitalDelivery.count({ where: { orderId } })).toBe(3);
  });

  it("يقبل غلاف السؤال المشفر ويحافظ على حد النص القديم ونطاق التذكرة", async () => {
    const { orderId } = unwrap(await createOrder(db, purchase()));
    const question = "enc:v1:" + "A".repeat(4040);
    const create = (text: string, scope = "private") =>
      db.digitalSupportCase.create({ data: { orderId, question: text, scope } });
    await expect(create(question)).resolves.toMatchObject({ orderId });
    await expect(create(question + "A")).rejects.toThrow();
    await expect(create("س".repeat(501))).rejects.toThrow();
    await expect(create(question, "unknown")).rejects.toThrow();
  });
});
