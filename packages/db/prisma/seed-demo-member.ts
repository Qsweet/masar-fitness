/**
 * بذر عضو تجريبي واحد («أحمد العتيبي» — 0550123456) باشتراك «رحلة الأبطال» مدفوع ونشط فعليًا
 * عبر محرك البيع الحقيقي (createOrder + markOrderPaid). للتطوير والمعاينة فقط؛ يرفض العمل بلا
 * SEED_DEMO_DATA=yes، وعلى قاعدة فيها عملاء غيره بلا متغير الإقرار (seed-guard.ts).
 */
import { randomBytes } from "node:crypto";
import { parseBuyer, type RequestLocale } from "@masar/domain";
import { createDb, type Db } from "../src/client";
import { createOrder, markOrderPaid } from "../src/commerce";
import { assertDemoSeedAllowed, DEMO_PHONE_E164 } from "./seed-guard";

const DEMO_PHONE_RAW = "0550123456";
const DEMO_NAME = "أحمد العتيبي";
const DEMO_PLAN_SLUG = "one-year";
const DEMO_PRICE_MINOR = 149_900;
const DEMO_IDEMPOTENCY_KEY = "00000000-0000-4000-8000-000000000550";
const DEMO_PROVIDER = "demo_seed";
const DEMO_PAYMENT_ID = "DEMO-SEED-PAY-001";
const PUBLIC_TOKEN_BYTES = 32;
const MAX_PENDING_ORDERS = 5;
const LOCALE: RequestLocale = "ar";

async function seedDemoOrder(db: Db): Promise<string> {
  const buyer = parseBuyer({ name: DEMO_NAME, mobile: DEMO_PHONE_RAW });
  if (!buyer.ok) {
    throw new Error(`Invalid demo buyer: ${buyer.error.map((e) => e.reason).join(", ")}`);
  }
  const now = new Date();
  const orderResult = await createOrder(db, {
    planSlug: DEMO_PLAN_SLUG,
    addonSlugs: [],
    couponCode: null,
    buyer: buyer.value,
    locale: LOCALE,
    idempotencyKey: DEMO_IDEMPOTENCY_KEY,
    publicToken: randomBytes(PUBLIC_TOKEN_BYTES).toString("base64url"),
    quotedTotalMinor: DEMO_PRICE_MINOR,
    maxPendingOrders: MAX_PENDING_ORDERS,
    now,
  });
  if (!orderResult.ok) {
    throw new Error(`createOrder failed: ${orderResult.error.reason}`);
  }
  const paidResult = await markOrderPaid(db, {
    orderId: orderResult.value.orderId,
    payment: {
      provider: DEMO_PROVIDER,
      providerPaymentId: DEMO_PAYMENT_ID,
      amountMinor: DEMO_PRICE_MINOR,
      currency: "SAR",
    },
    actor: "system",
    now,
    withoutReceipt: true,
  });
  if (!paidResult.ok) {
    throw new Error(`markOrderPaid failed: ${paidResult.error.reason}`);
  }
  return orderResult.value.reference;
}

async function main() {
  if (process.env.SEED_DEMO_DATA !== "yes") {
    throw new Error("Refusing to seed demo member without SEED_DEMO_DATA=yes.");
  }
  const url = process.env.DATABASE_URL;
  if (url === undefined || url === "") {
    throw new Error("DATABASE_URL is required.");
  }
  const db = createDb(url);
  try {
    await assertDemoSeedAllowed(db, process.env);
    const existing = await db.customer.findFirst({
      where: { phoneE164: DEMO_PHONE_E164 },
      include: { memberships: { take: 1 } },
    });
    if (existing !== null && existing.memberships.length > 0) {
      process.stdout.write(
        `Demo member (${DEMO_PHONE_RAW}) already seeded with active membership.\n`,
      );
      return;
    }
    const reference = await seedDemoOrder(db);
    process.stdout.write(
      `Seeded demo member "${DEMO_NAME}" (${DEMO_PHONE_RAW}) | Order: ${reference} | Membership active.\n`,
    );
  } finally {
    await db.$disconnect();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
});
