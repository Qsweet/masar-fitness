import { claimClosedTopups, claimPendingTopups, countWalletTopupAlerts } from "@masar/db";
import { TEST_NOW } from "@masar/db/test-support";
import { describe, expect, it } from "vitest";
import type { PaymentProvider } from "./port";
import { reconcileOnce } from "./reconcile";
import { RECONCILE_MAX_DURATION_MS, TOPUP_STEP_BUDGET_MS } from "./timing";
import { settleTopup } from "./topup";
import { MINUTE_MS, SESSION_MINUTES, TOPUP_AMOUNT, useTopupWorld } from "./topup-test-support";

/** سباقات الشحن الكثيفة، وحدود فحصه في الزمن (EA-015، المراجعة المستقلة). */
const SETTLEMENTS = 60;
const RECONCILE_EVERY = 8;
const REVERSALS = 20;
const ROUNDS = 6;
const DAY = 1_440;
const RACE_TIMEOUT_MS = 120_000;
const world = useTopupWorld();
const { openTopup, pay, balance, entries, statusOf, alerts, webhook, client } = world;

describe("سباقات على صف الشحن", () => {
  it(
    `${String(SETTLEMENTS)} تسوية و8 دورات من أربعة اتصالات: تسوية واحدة تُعلن، وقيد واحد`,
    async () => {
      for (let round = 0; round < ROUNDS; round += 1) {
        await world.reset();
        const { id, sessionId } = await openTopup();
        pay(sessionId);
        world.harness.setMinutes(10);
        const { deps } = world.harness;
        const settlements = Array.from({ length: SETTLEMENTS }, (_, index) => {
          const trigger = index % 3 === 0 ? "return" : "webhook";
          return settleTopup(
            { ...deps, db: client(index) },
            { sessionId, paymentId: null },
            trigger,
          );
        });
        const cycles = Array.from({ length: SETTLEMENTS / RECONCILE_EVERY }, (_, index) =>
          reconcileOnce({ ...deps, db: client(index) }),
        );
        const results = await Promise.all(settlements);
        const summaries = await Promise.all(cycles);
        const announced =
          results.filter(({ kind }) => kind === "settled").length +
          summaries.reduce((sum, { topupsCredited }) => sum + topupsCredited, 0);
        expect(announced).toBe(1);
        expect(await balance()).toBe(TOPUP_AMOUNT);
        expect(await entries()).toBe(1);
        expect(await statusOf(id)).toBe("settled");
      }
    },
    RACE_TIMEOUT_MS,
  );

  it(
    `${String(REVERSALS)} إشعار عكس متوازيًا: تنبيه واحد وسطر سجل واحد، والرصيد كما هو`,
    async () => {
      for (let round = 0; round < ROUNDS; round += 1) {
        await world.reset();
        const { sessionId } = await openTopup();
        const paymentId = pay(sessionId);
        await webhook(sessionId);
        world.harness.store.setPaymentState(paymentId, "voided");
        await Promise.all(
          Array.from({ length: REVERSALS }, (_, index) => webhook(sessionId, client(index))),
        );
        expect(await alerts()).toHaveLength(1);
        const logged = world.harness.logs.filter(({ event }) => event === "payment.incident_open");
        expect(logged).toHaveLength(1);
        expect(await balance()).toBe(TOPUP_AMOUNT);
      }
    },
    RACE_TIMEOUT_MS,
  );
});

describe("حد المطالبة وإحصاءات الجدول قديمة (ENG-093)", () => {
  const now = new Date(TEST_NOW.getTime() + 3 * DAY * MINUTE_MS);
  const base = { provider: "fake", now, limit: 2 };
  const pending = {
    ...base,
    baseIntervalMs: 1,
    maxIntervalMs: 2,
    alertedCheckedBefore: now,
    alertedCreatedAfter: TEST_NOW,
  };
  const closed = { ...base, closedAfter: TEST_NOW, checkedBefore: now };

  it.each([
    ["المعلّقة", "pending", () => claimPendingTopups(world.db, pending)],
    ["المحسومة", "expired", () => claimClosedTopups(world.db, closed)],
  ] as const)(
    "%s: لا يُطالَب بأكثر من الحد، ولا يُعلَّم غير المطالَب به",
    async (_l, status, claim) => {
      const ids: string[] = [];
      for (let index = 0; index < 12; index += 1) {
        ids.push((await openTopup(index)).id);
        // تقدير المخطِّط يبقى صفًا واحدًا، كجدول نما بعد آخر ANALYZE
        if (index === 0) await world.db.$executeRaw`ANALYZE wallet_topups`;
      }
      await world.db.$executeRaw`UPDATE wallet_topups SET status = ${status}`;
      expect((await claim()).map(({ id }) => id)).toEqual(ids.slice(0, 2));
      expect(await world.db.walletTopup.count({ where: { updatedAt: now } })).toBe(2);
    },
  );
});

describe("شحن نُبّه إليه وبقي معلّقًا", () => {
  /** دورة كل ساعة بين دقيقتين؛ يرجع عدد قراءات المزوّد. */
  async function readsBetween(from: number, to: number): Promise<number> {
    const before = world.harness.store.fetchCount;
    for (let minute = from; minute < to; minute += 60) {
      world.harness.setMinutes(minute);
      await reconcileOnce(world.harness.deps);
    }
    return world.harness.store.fetchCount - before;
  }

  it.each([
    ["مبلغ لا يطابق", { state: "paid", amountMinor: TOPUP_AMOUNT - 1 }],
    ["مال مردود", { state: "refunded" }],
  ] as const)("%s: مرة يوميًا سبعة أيام ثم يتوقف، ولا يُغلق", async (_label, payment) => {
    const { id, sessionId } = await openTopup();
    pay(sessionId, payment);
    expect(await readsBetween(SESSION_MINUTES + 1, SESSION_MINUTES + 2)).toBe(1);
    expect(await alerts()).toHaveLength(1);
    expect(await readsBetween(SESSION_MINUTES + 61, 7 * DAY)).toBe(6);
    expect(await readsBetween(7 * DAY + 60, 12 * DAY)).toBe(0);
    expect(await statusOf(id)).toBe("pending");
    expect(await alerts()).toHaveLength(1);
    // الإشعار لا يحده شيء: دفعة صحيحة لاحقة على الجلسة نفسها تُضاف
    pay(sessionId);
    expect((await webhook(sessionId)).kind).toBe("settled");
    expect(await balance()).toBe(TOPUP_AMOUNT);
  });

  it("تنبيه شحن لا يبطئ شحنًا آخر للعميل نفسه، ويُعدّ للنادي ومدته", async () => {
    const wrong = await openTopup();
    pay(wrong.sessionId, { state: "paid", amountMinor: 1 });
    await webhook(wrong.sessionId);
    const good = await openTopup(1);
    pay(good.sessionId);
    world.harness.setMinutes(10);
    await reconcileOnce(world.harness.deps);
    expect(await statusOf(good.id)).toBe("settled");
    const count = (since: Date) => countWalletTopupAlerts(world.db, world.clubId, since);
    expect(await count(TEST_NOW)).toBe(1);
    expect(await count(new Date(TEST_NOW.getTime() + DAY * MINUTE_MS))).toBe(0);
  });
});

describe("سقف وقت خطوتي الشحن", () => {
  /** كل قراءة تستهلك من ساعة الدورة: مزوّد بطيء. */
  function slowProvider(startMinute: number, minutesPerRead: number): PaymentProvider {
    const { provider } = world.harness.deps;
    let elapsed = 0;
    return {
      ...provider,
      fetchSession: (sessionId) => {
        elapsed += minutesPerRead;
        world.harness.setMinutes(startMinute + elapsed);
        return provider.fetchSession(sessionId);
      },
    };
  }

  it("مزوّد بطيء: الخطوة تتوقف عند سقفها، والباقي أول الدورة التالية", async () => {
    const minutesPerRead = 0.5;
    for (let index = 0; index < 6; index += 1) await openTopup(index);
    const last = await openTopup(6);
    pay(last.sessionId);
    world.harness.setMinutes(20);
    const deps = world.harness.withProvider(slowProvider(20, minutesPerRead));
    const perCycle = TOPUP_STEP_BUDGET_MS / (minutesPerRead * MINUTE_MS);
    expect(await reconcileOnce(deps)).toMatchObject({ topupsChecked: perCycle });
    expect(await reconcileOnce(deps)).toMatchObject({ topupsChecked: perCycle });
    expect(await reconcileOnce(deps)).toMatchObject({ topupsChecked: perCycle });
    expect(await statusOf(last.id)).toBe("pending");
    expect(await reconcileOnce(deps)).toMatchObject({ topupsCredited: 1 });
  });

  it("دورة استهلكت وقتها قبل خطوة الشحن: لا يبدأ فحص قرب نهاية القفل", async () => {
    await openTopup();
    const start = TEST_NOW.getTime() + 10 * MINUTE_MS;
    let calls = 0;
    // القراءة الأولى للساعة بداية الدورة، وما بعدها قرب نهاية عمر القفل
    const clock = (): Date => {
      calls += 1;
      return new Date(calls === 1 ? start : start + RECONCILE_MAX_DURATION_MS - 1);
    };
    const summary = await reconcileOnce({ ...world.harness.deps, clock });
    expect(summary).toMatchObject({ topupsChecked: 0, topupsRechecked: 0 });
  });
});
