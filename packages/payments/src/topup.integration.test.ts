import { applyTopupSnapshot, claimPendingTopups, creditWalletLedger } from "@masar/db";
import { TEST_NOW } from "@masar/db/test-support";
import { describe, expect, it } from "vitest";
import { ProviderError, type PaymentProvider } from "./port";
import { reconcileOnce } from "./reconcile";
import { RECONCILE_BATCH_SIZE } from "./timing";
import { MINUTE_MS, SESSION_MINUTES, TOPUP_AMOUNT, useTopupWorld } from "./topup-test-support";

/** شحن المحفظة على قاعدة حقيقية ومزوّد اختبار (EA-015): لا مال يضيع، ولا يُضاف مرتين. */
const AMOUNT = TOPUP_AMOUNT;
const DAY_MINUTES = 1_440;
const PARALLEL = 12;
const NO_ALERT_LIMITS = { alertedCheckedBefore: TEST_NOW, alertedCreatedAfter: TEST_NOW };
const world = useTopupWorld();
const { openTopup, pay, balance, entries, statusOf, alerts, webhook, client } = world;

/** الدفتر يرفض كل قيد جديد أثناء `work`: قيد CHECK مؤقت على قاعدة الاختبار وحدها. */
async function withBrokenLedger(work: () => Promise<void>): Promise<void> {
  await world.db.$executeRaw`
    ALTER TABLE wallet_ledger_entries ADD CONSTRAINT test_ledger_down CHECK (false) NOT VALID`;
  try {
    await work();
  } finally {
    await world.db.$executeRaw`ALTER TABLE wallet_ledger_entries DROP CONSTRAINT test_ledger_down`;
  }
}

describe("مطابقة شحن المحفظة", () => {
  it("مدفوع ضاع إشعاره وبعده ثلاثة أحدث منه معلّقة: المطابقة تضيف رصيده", async () => {
    const paid = await openTopup(0);
    const newer = [await openTopup(1), await openTopup(2), await openTopup(3)];
    pay(paid.sessionId);
    world.harness.setMinutes(10);
    expect(await reconcileOnce(world.harness.deps)).toMatchObject({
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
    world.harness.setMinutes(10);
    const settlements = Array.from({ length: PARALLEL }, (_, index) =>
      webhook(sessionId, client(index)),
    );
    const cycles = world.clients.map((db) => reconcileOnce({ ...world.harness.deps, db }));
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
    const { idempotencyKey } = await world.db.walletTopup.findUniqueOrThrow({ where: { id } });
    const { clubId, customerId } = world;
    const input = { clubId, customerId, amountMinor: AMOUNT, idempotencyKey };
    await creditWalletLedger(world.db, { ...input, entryKind: "topup_settled" });
    pay(sessionId);
    expect((await webhook(sessionId)).kind).toBe("settled");
    expect(await balance()).toBe(AMOUNT);
    expect(await entries()).toBe(1);
  });

  it("منتهٍ بلا دفع يُغلق بعد سؤال المزوّد، وجلسته المفتوحة تبقيه معلّقًا", async () => {
    const { id } = await openTopup();
    world.harness.setMinutes(10);
    await reconcileOnce(world.harness.deps);
    expect(await statusOf(id)).toBe("pending");
    world.harness.setMinutes(SESSION_MINUTES + 1);
    expect(await reconcileOnce(world.harness.deps)).toMatchObject({ topupsClosed: 1 });
    expect(await statusOf(id)).toBe("expired");
    expect(await balance()).toBe(0);
  });

  it("تعذّرت قراءة المزوّد: لا يُنهى الشحن مهما قدم", async () => {
    const { id } = await openTopup();
    const down: PaymentProvider = {
      ...world.harness.deps.provider,
      fetchSession: () =>
        Promise.resolve({
          ok: false,
          error: new ProviderError("unreachable", { httpStatus: 503 }),
        }),
    };
    world.harness.setMinutes(DAY_MINUTES);
    await reconcileOnce(world.harness.withProvider(down));
    expect(await statusOf(id)).toBe("pending");
    expect(world.harness.logs.some((line) => line.event === "payment.provider_error")).toBe(true);
  });

  it("دفعة متأخرة على شحن انتهى عندنا: يضيفها الإشعار، وتضيفها المطابقة إن ضاع", async () => {
    const viaWebhook = await openTopup();
    const viaReconcile = await openTopup();
    pay(viaWebhook.sessionId);
    pay(viaReconcile.sessionId);
    await world.db.walletTopup.updateMany({ data: { status: "expired", updatedAt: TEST_NOW } });
    expect((await webhook(viaWebhook.sessionId)).kind).toBe("settled");
    expect(await balance()).toBe(AMOUNT);
    world.harness.setMinutes(DAY_MINUTES + 1);
    await reconcileOnce(world.harness.deps);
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
    world.harness.setMinutes(SESSION_MINUTES + 2);
    await withBrokenLedger(async () => {
      expect(await reconcileOnce(world.harness.deps)).toMatchObject({
        topupsChecked: 2,
        topupsCredited: 0,
        topupsClosed: 1,
      });
      expect((await webhook(sessionId)).kind).toBe("ledger_error");
    });
    expect(await statusOf(id)).toBe("pending");
    expect(await statusOf(unpaid.id)).toBe("expired");
    expect(await balance()).toBe(0);
    const line = world.harness.logs.find((entry) => entry.event === "wallet.topup_ledger_error");
    expect(line).toMatchObject({ level: "error", fields: { topupId: id } });
    world.harness.setMinutes(DAY_MINUTES);
    await reconcileOnce(world.harness.deps);
    expect(await statusOf(id)).toBe("settled");
    expect(await balance()).toBe(AMOUNT);
  });

  it("حد الدفعة محترم والأقدم أولًا، ومطالبتان متوازيتان لا تأخذان الصف نفسه", async () => {
    const ids: string[] = [];
    for (let index = 0; index < 12; index += 1) {
      ids.push((await openTopup(index)).id);
    }
    const now = new Date(TEST_NOW.getTime() + 60 * MINUTE_MS);
    const input = {
      provider: "fake",
      now,
      limit: 5,
      baseIntervalMs: 1,
      maxIntervalMs: 2,
      ...NO_ALERT_LIMITS,
    };
    const first = await claimPendingTopups(world.db, input);
    expect(first.map((topup) => topup.id)).toEqual(ids.slice(0, 5));
    const [a, b] = await Promise.all([
      claimPendingTopups(client(1), input),
      claimPendingTopups(client(2), input),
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
    world.harness.setMinutes(10);
    const first = await reconcileOnce(world.harness.deps);
    expect(first).toMatchObject({ topupsChecked: RECONCILE_BATCH_SIZE, topupsCredited: 0 });
    expect(await reconcileOnce(world.harness.deps)).toMatchObject({
      topupsChecked: 1,
      topupsCredited: 1,
    });
  });

  it("الفحص يتباعد: ما قُرئ الآن لا يُقرأ في الدورة التالية فورًا", async () => {
    await openTopup();
    world.harness.setMinutes(3);
    expect(await reconcileOnce(world.harness.deps)).toMatchObject({ topupsChecked: 1 });
    world.harness.setMinutes(5);
    expect(await reconcileOnce(world.harness.deps)).toMatchObject({ topupsChecked: 0 });
    world.harness.setMinutes(6);
    expect(await reconcileOnce(world.harness.deps)).toMatchObject({ topupsChecked: 1 });
  });
});

describe("تنبيهات الشحن: بلا قرار مالي آلي", () => {
  it("عكس المزوّد شحنًا أُضيف: الرصيد كما هو، وتنبيه واحد مهما تكرر الفحص", async () => {
    const { id, sessionId } = await openTopup();
    const paymentId = pay(sessionId);
    await webhook(sessionId);
    await world.db.walletTopup.update({ where: { id }, data: { updatedAt: TEST_NOW } });
    world.harness.store.setPaymentState(paymentId, "refunded");
    world.harness.setMinutes(DAY_MINUTES + 1);
    expect(await reconcileOnce(world.harness.deps)).toMatchObject({ topupsRechecked: 1 });
    await Promise.all(world.clients.map((db) => webhook(sessionId, db)));
    expect(await balance()).toBe(AMOUNT);
    expect(await entries()).toBe(1);
    expect(await statusOf(id)).toBe("settled");
    const rows = await alerts();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      action: "wallet_topup_provider_reversed",
      actor: "provider",
      entityId: world.customerId,
      data: { topupId: id, providerPaymentId: paymentId, amountMinor: AMOUNT },
    });
    const logged = world.harness.logs.filter((line) => line.event === "payment.incident_open");
    expect(logged).toHaveLength(1);
  });

  it("مبلغ لا يطابق الشحن: لا رصيد ولا إنهاء، وتنبيه", async () => {
    const { id, sessionId } = await openTopup();
    pay(sessionId, { state: "paid", amountMinor: AMOUNT - 1 });
    world.harness.setMinutes(SESSION_MINUTES + 1);
    await reconcileOnce(world.harness.deps);
    expect(await statusOf(id)).toBe("pending");
    expect(await balance()).toBe(0);
    expect((await alerts()).map((row) => row.action)).toEqual(["wallet_topup_amount_mismatch"]);
  });

  it("مرجع لا نعرفه أو شحن محذوف المعرّف: لا أثر", async () => {
    expect((await webhook("fake_s_unknown")).kind).toBe("not_found");
    const missing = "0193a000-0000-7000-8000-00000000dead";
    const { sessionId } = await openTopup();
    const view = await world.harness.deps.provider.fetchSession(sessionId);
    if (!view.ok) throw new Error("جلسة الاختبار لم تُقرأ");
    const input = { topupId: missing, snapshot: view.value.snapshot, now: TEST_NOW };
    expect((await applyTopupSnapshot(world.db, input)).ok).toBe(false);
    expect(await entries()).toBe(0);
  });
});
