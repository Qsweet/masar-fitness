import { readFileSync } from "node:fs";
import { afterAll, beforeAll, expect, it } from "vitest";
import {
  createDb,
  createOrder,
  getOrderDetail,
  listUndeliveredMessages,
  markOrderPaid,
  sweepDigitalDeliveries,
  type Db,
} from "./index";
import { createTestClub } from "./test-support/commerce-fixtures";
import { orderInput, testDatabaseUrl, unwrap } from "./test-support/commerce-orders";
import { createApprovedDigitalProgram } from "./test-support/digital-fixtures";
import { resetCommerceTables } from "./test-support/reset-database";

/** جملة البيانات الوحيدة في ترحيل الطابور، بنصها من الملف، على صفوف كما تركها الإصدار السابق. */
const PRICE = 49_900;
const HOUR_MS = 3_600_000;
const MIGRATION = readFileSync(
  new URL(
    "../prisma/migrations/20261226110000_customer_message_queue/migration.sql",
    import.meta.url,
  ),
  "utf8",
);
const DATA_STATEMENT = /^UPDATE "digital_delivery"[^;]*;/m.exec(MIGRATION)?.[0] ?? "";

let db: Db;
let clubId: string;

beforeAll(async () => {
  db = createDb(testDatabaseUrl());
  await resetCommerceTables(db);
  clubId = await createTestClub(db, { membershipStartRule: null });
});

afterAll(async () => {
  await resetCommerceTables(db);
  await db.$disconnect();
});

it("اشتراك أقدم من يوم: رسالته المعلّقة skipped، فأول دورة لا تملأ تنبيه اللوحة", async () => {
  const offer = await createApprovedDigitalProgram(db, clubId, PRICE);
  const now = new Date();
  const enroll = async (hoursAgo: number): Promise<string> => {
    const at = new Date(now.getTime() - hoursAgo * HOUR_MS);
    const input = orderInput(offer.program.slug, PRICE, { digital: offer.checkout, now: at });
    const { orderId } = unwrap(await createOrder(db, input));
    const payment = {
      provider: "test",
      providerPaymentId: orderId,
      amountMinor: PRICE,
      currency: "SAR",
    };
    unwrap(await markOrderPaid(db, { orderId, payment, actor: "provider", now: at }));
    return orderId;
  };
  const old = await enroll(30 * 24);
  const recent = await enroll(1);
  const before = await db.digitalDelivery.findUniqueOrThrow({
    where: { orderId_target: { orderId: old, target: "activation" } },
  });
  expect(DATA_STATEMENT).not.toBe("");
  await db.$executeRawUnsafe(DATA_STATEMENT);

  const activations = await db.digitalDelivery.findMany({ where: { target: "activation" } });
  expect(activations.find((row) => row.orderId === old)).toMatchObject({
    state: "skipped",
    lastReason: "predates_queue",
    updatedAt: before.updatedAt,
  });
  expect(activations.find((row) => row.orderId === recent)?.state).toBe("pending");

  const detail = await getOrderDetail(db, clubId, old, now);
  expect(detail?.messages).toContainEqual({
    kind: "activation",
    state: "predates_queue",
    attempts: 0,
    attemptedAt: null,
  });

  await sweepDigitalDeliveries(db, now);
  expect(await listUndeliveredMessages(db, clubId, new Date(0), 5)).toEqual({
    total: 0,
    orders: [],
  });
});
