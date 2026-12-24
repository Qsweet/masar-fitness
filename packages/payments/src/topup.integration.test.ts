import { applyTopupSnapshot, claimPendingTopups, creditWalletLedger, type Db } from "@masar/db";
import {
  createDbClients,
  createTestClub,
  disconnectAll,
  resetCommerceTables,
  TEST_NOW,
  testPhone,
} from "@masar/db/test-support";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { FakePaymentInput } from "./fake/fake-provider";
import { ProviderError, type PaymentProvider } from "./port";
import { reconcileOnce } from "./reconcile";
import { createHarness, type Harness } from "./test-support";
import { RECONCILE_BATCH_SIZE } from "./timing";
import { settleTopup } from "./topup";

/** شحن المحفظة على قاعدة حقيقية ومزوّد اختبار (EA-015): لا مال يضيع، ولا يُضاف مرتين. */
const AMOUNT = 25_000;
const MINUTE_MS = 60_000;
const SESSION_MINUTES = 30;
const DAY_MINUTES = 1_440;
const PARALLEL = 12;

let clients: [Db, Db, Db, Db];
let db: Db;
let clubId = "";
let customerId = "";
let walletId = "";
let harness: Harness;
let sequence = 0;

async function truncateWallet(): Promise<void> {
  await db.$executeRaw`
    TRUNCATE wallet_topups, wallet_ledger_entries, wallet_accounts, audit_logs, customers CASCADE`;
}

beforeAll(async () => {
  clients = createDbClients(4) as [Db, Db, Db, Db];
  [db] = clients;
  await resetCommerceTables(db);
  clubId = await createTestClub(db);
});

beforeEach(async () => {
  await truncateWallet();
  harness = createHarness(db);
  const phoneE164 = testPhone(1);
  customerId = (await db.customer.create({ data: { clubId, phoneE164 } })).id;
  walletId = (await db.walletAccount.create({ data: { clubId, customerId, currency: "SAR" } })).id;
});

afterAll(async () => {
  await truncateWallet();
  await resetCommerceTables(db);
  await disconnectAll(clients);
});

/** شحن معلّق أُنشئ عند `TEST_NOW + atMinute` وجلسته عند المزوّد. */
async function openTopup(atMinute = 0): Promise<{ id: string; sessionId: string }> {
  sequence += 1;
  const createdAt = new Date(TEST_NOW.getTime() + atMinute * MINUTE_MS);
  const base = { clubId, customerId, walletId, amountMinor: AMOUNT, provider: "fake" };
  const { id } = await db.walletTopup.create({
    data: { ...base, idempotencyKey: `topup:test-${String(sequence)}`, createdAt },
  });
  const session = harness.store.open({
    attemptId: id,
    orderReference: "TOPUP-TEST",
    amountMinor: AMOUNT,
    currency: "SAR",
    description: "شحن",
    successUrl: "http://127.0.0.1/ar/account",
    backUrl: "http://127.0.0.1/ar/account",
    expiresAt: new Date(createdAt.getTime() + SESSION_MINUTES * MINUTE_MS),
  });
  await db.walletTopup.update({
    where: { id },
    data: { providerSessionId: session.sessionId, updatedAt: createdAt },
  });
  return { id, sessionId: session.sessionId };
}

function pay(sessionId: string, input: FakePaymentInput = { state: "paid" }): string {
  return harness.store.addPayment(sessionId, input)?.paymentId ?? "";
}

const balance = async () =>
  (await db.walletAccount.findUniqueOrThrow({ where: { id: walletId } })).balanceMinor;
const entries = () => db.walletLedgerEntry.count({ where: { walletId } });
const statusOf = async (id: string) =>
  (await db.walletTopup.findUniqueOrThrow({ where: { id } })).status;
const alerts = () =>
  db.auditLog.findMany({ where: { entityType: "wallet_account" }, orderBy: { createdAt: "asc" } });
const webhook = (sessionId: string, client = db) =>
  settleTopup({ ...harness.deps, db: client }, { sessionId, paymentId: null }, "webhook");

/** الدفتر يرفض كل قيد جديد أثناء `work`: قيد CHECK مؤقت على قاعدة الاختبار وحدها. */
async function withBrokenLedger(work: () => Promise<void>): Promise<void> {
  await db.$executeRaw`
    ALTER TABLE wallet_ledger_entries ADD CONSTRAINT test_ledger_down CHECK (false) NOT VALID`;
  try {
    await work();
  } finally {
    await db.$executeRaw`ALTER TABLE wallet_ledger_entries DROP CONSTRAINT test_ledger_down`;
  }
}

describe("مطابقة شحن المحفظة", () => {
  it("مدفوع ضاع إشعاره وبعده ثلاثة أحدث منه معلّقة: المطابقة تضيف رصيده", async () => {
    const paid = await openTopup(0);
    const newer = [await openTopup(1), await openTopup(2), await openTopup(3)];
    pay(paid.sessionId);
    harness.setMinutes(10);
    expect(await reconcileOnce(harness.deps)).toMatchObject({
      topupsChecked: 4,
      topupsCredited: 1,
      topupsClosed: 0,
    });
    expect(await balance()).toBe(AMOUNT);
    expect(await statusOf(paid.id)).toBe("settled");
    for (const topup of newer) {
      expect(await statusOf(topup.id)).toBe("pending");
    }
  });

  it("تسويات متوازية من أربعة اتصالات والمطابقة معها: قيد واحد ورصيد واحد", async () => {
    const { id, sessionId } = await openTopup();
    pay(sessionId);
    harness.setMinutes(10);
    const settlements = Array.from({ length: PARALLEL }, (_, index) =>
      webhook(sessionId, clients[index % clients.length]),
    );
    const cycles = clients.map((client) => reconcileOnce({ ...harness.deps, db: client }));
    const [results, summaries] = await Promise.all([Promise.all(settlements), Promise.all(cycles)]);
    const credited = results.filter((result) => result.kind === "settled").length;
    const byCycles = summaries.reduce((sum, summary) => sum + summary.topupsCredited, 0);
    expect(credited + byCycles).toBe(1);
    expect(results.every((r) => r.kind === "settled" || r.kind === "already_settled")).toBe(true);
    expect(await balance()).toBe(AMOUNT);
    expect(await entries()).toBe(1);
    expect(await statusOf(id)).toBe("settled");
  });

  it("قيد كُتب قبل التوقف ولم يُعلَّم شحنه: يُعلَّم مسوّى بلا رصيد ثانٍ", async () => {
    const { id, sessionId } = await openTopup();
    const { idempotencyKey } = await db.walletTopup.findUniqueOrThrow({ where: { id } });
    const input = { clubId, customerId, amountMinor: AMOUNT, idempotencyKey };
    await creditWalletLedger(db, { ...input, entryKind: "topup_settled" });
    pay(sessionId);
    expect((await webhook(sessionId)).kind).toBe("settled");
    expect(await balance()).toBe(AMOUNT);
    expect(await entries()).toBe(1);
  });

  it("منتهٍ بلا دفع يُغلق بعد سؤال المزوّد، وجلسته المفتوحة تبقيه معلّقًا", async () => {
    const { id } = await openTopup();
    harness.setMinutes(10);
    await reconcileOnce(harness.deps);
    expect(await statusOf(id)).toBe("pending");
    harness.setMinutes(SESSION_MINUTES + 1);
    expect(await reconcileOnce(harness.deps)).toMatchObject({ topupsClosed: 1 });
    expect(await statusOf(id)).toBe("expired");
    expect(await balance()).toBe(0);
  });

  it("تعذّرت قراءة المزوّد: لا يُنهى الشحن مهما قدم", async () => {
    const { id } = await openTopup();
    const down: PaymentProvider = {
      ...harness.deps.provider,
      fetchSession: () =>
        Promise.resolve({
          ok: false,
          error: new ProviderError("unreachable", { httpStatus: 503 }),
        }),
    };
    harness.setMinutes(DAY_MINUTES);
    await reconcileOnce(harness.withProvider(down));
    expect(await statusOf(id)).toBe("pending");
    expect(harness.logs.some((line) => line.event === "payment.provider_error")).toBe(true);
  });

  it("دفعة متأخرة على شحن انتهى عندنا: يضيفها الإشعار، وتضيفها المطابقة إن ضاع", async () => {
    const viaWebhook = await openTopup();
    const viaReconcile = await openTopup();
    pay(viaWebhook.sessionId);
    pay(viaReconcile.sessionId);
    await db.walletTopup.updateMany({ data: { status: "expired", updatedAt: TEST_NOW } });
    expect((await webhook(viaWebhook.sessionId)).kind).toBe("settled");
    expect(await balance()).toBe(AMOUNT);
    harness.setMinutes(DAY_MINUTES + 1);
    await reconcileOnce(harness.deps);
    expect(await statusOf(viaReconcile.id)).toBe("settled");
    expect(await balance()).toBe(2 * AMOUNT);
    expect(await entries()).toBe(2);
  });
});

describe("أعطال الشحن وحدوده", () => {
  it("الدفتر رفض القيد: يبقى معلّقًا بلا رصيد ويُسجَّل، ولا يوقف غيره، ثم يُضاف", async () => {
    const { id, sessionId } = await openTopup();
    const unpaid = await openTopup(1);
    pay(sessionId);
    harness.setMinutes(SESSION_MINUTES + 2);
    await withBrokenLedger(async () => {
      expect(await reconcileOnce(harness.deps)).toMatchObject({
        topupsChecked: 2,
        topupsCredited: 0,
        topupsClosed: 1,
      });
      expect((await webhook(sessionId)).kind).toBe("ledger_error");
    });
    expect(await statusOf(id)).toBe("pending");
    expect(await statusOf(unpaid.id)).toBe("expired");
    expect(await balance()).toBe(0);
    const line = harness.logs.find((entry) => entry.event === "wallet.topup_ledger_error");
    expect(line).toMatchObject({ level: "error", fields: { topupId: id } });
    harness.setMinutes(DAY_MINUTES);
    await reconcileOnce(harness.deps);
    expect(await statusOf(id)).toBe("settled");
    expect(await balance()).toBe(AMOUNT);
  });

  it("حد الدفعة محترم والأقدم أولًا، ومطالبتان متوازيتان لا تأخذان الصف نفسه", async () => {
    const ids: string[] = [];
    for (let index = 0; index < 12; index += 1) {
      ids.push((await openTopup(index)).id);
    }
    const now = new Date(TEST_NOW.getTime() + 60 * MINUTE_MS);
    const input = { provider: "fake", now, limit: 5, baseIntervalMs: 1, maxIntervalMs: 2 };
    const first = await claimPendingTopups(db, input);
    expect(first.map((topup) => topup.id)).toEqual(ids.slice(0, 5));
    const [a, b] = await Promise.all([
      claimPendingTopups(clients[1], input),
      claimPendingTopups(clients[2], input),
    ]);
    const claimed = [...a, ...b].map((topup) => topup.id);
    expect(a.length).toBeLessThanOrEqual(5);
    expect(b.length).toBeLessThanOrEqual(5);
    expect(new Set(claimed).size).toBe(claimed.length);
    expect(claimed.some((id) => ids.slice(0, 5).includes(id))).toBe(false);
  });

  it("أكثر من دفعة واحدة: دورتان تغطيانها كلها، ولا يحجب القديمُ المفحوصُ غيره", async () => {
    for (let index = 0; index < RECONCILE_BATCH_SIZE; index += 1) {
      await openTopup(0);
    }
    const last = await openTopup(1);
    pay(last.sessionId);
    harness.setMinutes(10);
    const first = await reconcileOnce(harness.deps);
    expect(first).toMatchObject({ topupsChecked: RECONCILE_BATCH_SIZE, topupsCredited: 0 });
    expect(await reconcileOnce(harness.deps)).toMatchObject({
      topupsChecked: 1,
      topupsCredited: 1,
    });
  });

  it("الفحص يتباعد: ما قُرئ الآن لا يُقرأ في الدورة التالية فورًا", async () => {
    await openTopup();
    harness.setMinutes(3);
    expect(await reconcileOnce(harness.deps)).toMatchObject({ topupsChecked: 1 });
    harness.setMinutes(5);
    expect(await reconcileOnce(harness.deps)).toMatchObject({ topupsChecked: 0 });
    harness.setMinutes(6);
    expect(await reconcileOnce(harness.deps)).toMatchObject({ topupsChecked: 1 });
  });
});

describe("تنبيهات الشحن: بلا قرار مالي آلي", () => {
  it("عكس المزوّد شحنًا أُضيف: الرصيد كما هو، وتنبيه واحد مهما تكرر الفحص", async () => {
    const { id, sessionId } = await openTopup();
    const paymentId = pay(sessionId);
    await webhook(sessionId);
    await db.walletTopup.update({ where: { id }, data: { updatedAt: TEST_NOW } });
    harness.store.setPaymentState(paymentId, "refunded");
    harness.setMinutes(DAY_MINUTES + 1);
    expect(await reconcileOnce(harness.deps)).toMatchObject({ topupsRechecked: 1 });
    await Promise.all(clients.map((client) => webhook(sessionId, client)));
    expect(await balance()).toBe(AMOUNT);
    expect(await entries()).toBe(1);
    expect(await statusOf(id)).toBe("settled");
    const rows = await alerts();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      action: "wallet_topup_provider_reversed",
      actor: "provider",
      entityId: customerId,
      data: { topupId: id, providerPaymentId: paymentId, amountMinor: AMOUNT },
    });
    const logged = harness.logs.filter((line) => line.event === "payment.incident_open");
    expect(logged).toHaveLength(1);
  });

  it("مبلغ لا يطابق الشحن: لا رصيد ولا إنهاء، وتنبيه", async () => {
    const { id, sessionId } = await openTopup();
    pay(sessionId, { state: "paid", amountMinor: AMOUNT - 1 });
    harness.setMinutes(SESSION_MINUTES + 1);
    await reconcileOnce(harness.deps);
    expect(await statusOf(id)).toBe("pending");
    expect(await balance()).toBe(0);
    expect((await alerts()).map((row) => row.action)).toEqual(["wallet_topup_amount_mismatch"]);
  });

  it("مرجع لا نعرفه أو شحن محذوف المعرّف: لا أثر", async () => {
    expect((await webhook("fake_s_unknown")).kind).toBe("not_found");
    const missing = "0193a000-0000-7000-8000-00000000dead";
    const { sessionId } = await openTopup();
    const view = await harness.deps.provider.fetchSession(sessionId);
    if (!view.ok) throw new Error("جلسة الاختبار لم تُقرأ");
    const input = { topupId: missing, snapshot: view.value.snapshot, now: TEST_NOW };
    expect((await applyTopupSnapshot(db, input)).ok).toBe(false);
    expect(await entries()).toBe(0);
  });
});
