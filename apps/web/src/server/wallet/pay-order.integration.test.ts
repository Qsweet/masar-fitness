import {
  createDb,
  createOrder,
  createPaymentAttempt,
  creditWalletLedger,
  markOrderPaid,
  type Db,
} from "@masar/db";
import {
  applyTestSnapshot,
  createDbClients,
  createPlan,
  createTestClub,
  disconnectAll,
  failure,
  openTestAttempt,
  installmentOrderInput,
  orderInput,
  paymentSnapshot,
  resetCommerceTables,
  setInstallmentsEnabled,
  sessionSnapshot,
  TEST_MIN_PAYMENT_MINUTES,
  TEST_NOW,
  TEST_PROVIDER,
  testBuyer,
  testDatabaseUrl,
  testPhone,
  unwrap,
  type TestProduct,
} from "@masar/db/test-support";
import { DomainError, err } from "@masar/domain";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { payOrderFromWallet, type SettleStep } from "./pay-order";

/**
 * السداد من المحفظة على قاعدة حقيقية: لا خصم بلا تسوية (P0)، ولا سداد مع محاولة بوابة حيّة
 * حتى لا يُحصَّل الطلب مرتين (P1-2). بيانات اصطناعية ومزوّد اختبار، بلا أي اتصال خارجي.
 */
const PLAN_PRICE = 90_000;
const TOPUP = 200_000;
const MINUTE_MS = 60_000;
const PAY_AT = new Date(TEST_NOW.getTime() + MINUTE_MS);
const RACE_ROUNDS = 8;

let db: Db;
let clients: Db[];
let clubId = "";
let plan: TestProduct;
let phoneIndex = 0;

interface Scenario {
  readonly orderId: string;
  readonly publicToken: string;
  readonly customerId: string;
  readonly totalMinor: number;
}

beforeAll(async () => {
  db = createDb(testDatabaseUrl());
  clients = createDbClients(2);
  await resetCommerceTables(db);
  clubId = await createTestClub(db);
  plan = await createPlan(db, clubId, { priceMinor: PLAN_PRICE, durationMonths: 1 });
});

beforeEach(async () => {
  await db.$executeRaw`
    TRUNCATE wallet_topups, wallet_ledger_entries, wallet_accounts, payment_incidents,
      payment_attempts, audit_logs, memberships, order_discounts, order_items, orders, customers CASCADE`;
});

afterAll(async () => {
  await db.$executeRaw`TRUNCATE wallet_topups, wallet_ledger_entries, wallet_accounts CASCADE`;
  await resetCommerceTables(db);
  await disconnectAll(clients);
  await db.$disconnect();
});

/** طلب معلّق لعميل جديد، ومحفظته مشحونة بـ`balanceMinor` (صفر = بلا محفظة). */
async function scenario(balanceMinor = TOPUP): Promise<Scenario> {
  phoneIndex += 1;
  const input = orderInput(plan.slug, PLAN_PRICE, { buyer: testBuyer(testPhone(phoneIndex)) });
  const created = unwrap(await createOrder(db, input));
  const order = await db.order.findUniqueOrThrow({ where: { id: created.orderId } });
  if (balanceMinor > 0) {
    unwrap(
      await creditWalletLedger(db, {
        clubId,
        customerId: order.customerId,
        entryKind: "topup_settled",
        amountMinor: balanceMinor,
        idempotencyKey: `test-topup:${order.id}`,
      }),
    );
  }
  return {
    orderId: order.id,
    publicToken: order.publicToken,
    customerId: order.customerId,
    totalMinor: order.totalMinor,
  };
}

function pay(target: Scenario, client: Db = db, settle?: SettleStep) {
  const input = { publicToken: target.publicToken, customerId: target.customerId, now: PAY_AT };
  return settle === undefined
    ? payOrderFromWallet(client, input)
    : payOrderFromWallet(client, input, settle);
}

async function balanceOf(customerId: string): Promise<number> {
  const wallet = await db.walletAccount.findUnique({ where: { customerId } });
  return wallet === null ? 0 : wallet.balanceMinor + wallet.bonusBalanceMinor;
}

function debitCount(orderId: string): Promise<number> {
  return db.walletLedgerEntry.count({ where: { entryKind: "order_debit", referenceId: orderId } });
}

function orderStatus(orderId: string): Promise<string> {
  return db.order.findUniqueOrThrow({ where: { id: orderId } }).then((row) => row.status);
}

describe("payOrderFromWallet: السداد الناجح", () => {
  it("طلب مقسَّط: يخصم الدفعة الأولى وحدها (القرار 220)", async () => {
    const YEAR_PRICE = 149_900;
    const FIRST_PAYMENT = 29_900;
    const year = await createPlan(db, clubId, { priceMinor: YEAR_PRICE, durationMonths: 12 });
    await setInstallmentsEnabled(db, clubId, true);
    const funded = await scenario();
    const { customerPhoneE164 } = await db.order.findUniqueOrThrow({
      where: { id: funded.orderId },
    });
    const input = await installmentOrderInput(
      db,
      { clubId, slug: year.slug, priceMinor: YEAR_PRICE },
      customerPhoneE164,
    );
    const { orderId, publicToken } = unwrap(await createOrder(db, input));
    unwrap(await pay({ ...funded, orderId, publicToken }));
    expect(await balanceOf(funded.customerId)).toBe(TOPUP - FIRST_PAYMENT);
    expect(await orderStatus(orderId)).toBe("fulfilled");
  });

  it("يخصم الإجمالي مرة واحدة ويسجّل الدفعة باسم المحفظة ويفعّل الاشتراك", async () => {
    const target = await scenario();
    const paid = unwrap(await pay(target));
    expect(paid.orderId).toBe(target.orderId);
    expect(await balanceOf(target.customerId)).toBe(TOPUP - target.totalMinor);
    expect(await debitCount(target.orderId)).toBe(1);
    const order = await db.order.findUniqueOrThrow({ where: { id: target.orderId } });
    expect(order.paidProvider).toBe("masar_wallet");
    expect(await db.orderReceipt.count({ where: { orderId: target.orderId } })).toBe(1);
    expect(await db.membership.count({ where: { orderId: target.orderId } })).toBe(1);
  });

  it("النداء المكرر لا يخصم مرة ثانية", async () => {
    const target = await scenario();
    unwrap(await pay(target));
    expect(failure(await pay(target)).reason).toBe("order.not_payable");
    expect(await balanceOf(target.customerId)).toBe(TOPUP - target.totalMinor);
    expect(await debitCount(target.orderId)).toBe(1);
  });

  it("نداءان متزامنان: خصم واحد واشتراك واحد", async () => {
    const target = await scenario();
    const results = await Promise.all(clients.map((client) => pay(target, client)));
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(await balanceOf(target.customerId)).toBe(TOPUP - target.totalMinor);
    expect(await debitCount(target.orderId)).toBe(1);
    expect(await db.membership.count({ where: { orderId: target.orderId } })).toBe(1);
  });
});

describe("payOrderFromWallet: لا خصم بلا تسوية", () => {
  it("طلب سوّاه مزوّد آخر: يُرفض والرصيد كما هو وبلا قيد في الدفتر", async () => {
    const target = await scenario();
    unwrap(
      await markOrderPaid(db, {
        orderId: target.orderId,
        payment: {
          provider: TEST_PROVIDER,
          providerPaymentId: "tp_other_provider",
          amountMinor: target.totalMinor,
          currency: "SAR",
        },
        actor: "provider",
        now: TEST_NOW,
      }),
    );
    expect(failure(await pay(target)).reason).toBe("order.not_payable");
    expect(await balanceOf(target.customerId)).toBe(TOPUP);
    expect(await debitCount(target.orderId)).toBe(0);
    const order = await db.order.findUniqueOrThrow({ where: { id: target.orderId } });
    expect(order.paidProvider).toBe(TEST_PROVIDER);
  });

  it("رفض التسوية بعد الخصم يتراجع عن الخصم وقيده (كان يُعتمد والطلب غير مدفوع)", async () => {
    const target = await scenario();
    const refuse: SettleStep = () =>
      Promise.resolve(err(new DomainError("conflict", "order.already_paid")));
    expect(failure(await pay(target, db, refuse)).reason).toBe("order.already_paid");
    expect(await balanceOf(target.customerId)).toBe(TOPUP);
    expect(await debitCount(target.orderId)).toBe(0);
    expect(await orderStatus(target.orderId)).toBe("pending_payment");
    expect(await db.orderReceipt.count({ where: { orderId: target.orderId } })).toBe(0);
    // مفتاح الخصم لم يُستهلك: إعادة المحاولة تسدّد فعلًا
    unwrap(await pay(target));
    expect(await balanceOf(target.customerId)).toBe(TOPUP - target.totalMinor);
  });

  it("رصيد غير كافٍ أو بلا محفظة: رفض بلا أي كتابة", async () => {
    const poor = await scenario(PLAN_PRICE - 1);
    expect(failure(await pay(poor)).reason).toBe("wallet.insufficient_balance");
    expect(await balanceOf(poor.customerId)).toBe(PLAN_PRICE - 1);
    const none = await scenario(0);
    expect(failure(await pay(none)).reason).toBe("wallet.insufficient_balance");
    expect(await orderStatus(none.orderId)).toBe("pending_payment");
  });

  it("طلب عميل آخر أو طلب انتهت مهلته: غير قابل للسداد", async () => {
    const mine = await scenario();
    const other = await scenario();
    const stolen = { ...other, customerId: mine.customerId };
    expect(failure(await pay(stolen)).reason).toBe("order.not_payable");
    const order = await db.order.findUniqueOrThrow({ where: { id: mine.orderId } });
    const late = await payOrderFromWallet(db, {
      publicToken: mine.publicToken,
      customerId: mine.customerId,
      now: order.expiresAt,
    });
    expect(failure(late).reason).toBe("order.not_payable");
    expect(await balanceOf(mine.customerId)).toBe(TOPUP);
    expect(await debitCount(other.orderId)).toBe(0);
  });
});

describe("payOrderFromWallet: لا تحصيل مزدوج مع بوابة الدفع", () => {
  it("محاولة بوابة حيّة: يُرفض السداد من المحفظة، ثم تُسوّى دفعة البوابة مرة واحدة", async () => {
    const target = await scenario();
    const attempt = await openTestAttempt(db, target.orderId);
    expect(failure(await pay(target)).reason).toBe("payment.attempt_in_progress");
    expect(await balanceOf(target.customerId)).toBe(TOPUP);
    expect(await debitCount(target.orderId)).toBe(0);
    const outcome = await applyTestSnapshot(
      db,
      attempt,
      sessionSnapshot(attempt, [paymentSnapshot(attempt, "paid")]),
      PAY_AT,
    );
    expect(outcome.settlement).toBe("paid");
    expect(outcome.openedIncidents).toEqual([]);
    expect(await balanceOf(target.customerId)).toBe(TOPUP);
  });

  it("بعد السداد من المحفظة لا تُفتح محاولة بوابة للطلب", async () => {
    const target = await scenario();
    unwrap(await pay(target));
    const started = await createPaymentAttempt(db, {
      orderId: target.orderId,
      provider: TEST_PROVIDER,
      providerMode: "test",
      minPaymentMinutes: TEST_MIN_PAYMENT_MINUTES,
      now: PAY_AT,
    });
    expect(failure(started).reason).toBe("order.not_payable");
  });

  it("سباق المحفظة مع فتح محاولة بوابة: يفوز واحد فقط في كل جولة", async () => {
    for (let round = 0; round < RACE_ROUNDS; round += 1) {
      const target = await scenario();
      const [wallet, gateway] = await Promise.all([
        pay(target, clients[0]),
        createPaymentAttempt(clients[1] ?? db, {
          orderId: target.orderId,
          provider: TEST_PROVIDER,
          providerMode: "test",
          minPaymentMinutes: TEST_MIN_PAYMENT_MINUTES,
          now: PAY_AT,
        }),
      ]);
      expect([wallet.ok, gateway.ok].filter(Boolean)).toHaveLength(1);
      const liveAttempts = await db.paymentAttempt.count({ where: { orderId: target.orderId } });
      expect(liveAttempts).toBe(wallet.ok ? 0 : 1);
      expect(await debitCount(target.orderId)).toBe(wallet.ok ? 1 : 0);
    }
  });
});
