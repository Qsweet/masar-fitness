/** عدّة اختبارات شحن المحفظة: نادٍ وعميل ومحفظة ومزوّد اختبار، تُصفَّر قبل كل اختبار. */
import type { Db } from "@masar/db";
import {
  createDbClients,
  createTestClub,
  disconnectAll,
  resetCommerceTables,
  TEST_NOW,
  testPhone,
} from "@masar/db/test-support";
import { afterAll, beforeAll, beforeEach } from "vitest";
import type { FakePaymentInput } from "./fake/fake-provider";
import { createHarness, type Harness } from "./test-support";
import { settleTopup } from "./topup";

export const TOPUP_AMOUNT = 25_000;
export const MINUTE_MS = 60_000;
export const SESSION_MINUTES = 30;
const CLIENTS = 4;

class TopupWorld {
  clients: Db[] = [];
  clubId = "";
  customerId = "";
  walletId = "";
  private current: Harness | undefined;
  private sequence = 0;

  get db(): Db {
    return this.client(0);
  }

  get harness(): Harness {
    if (this.current === undefined) throw new Error("العدّة لم تُجهَّز");
    return this.current;
  }

  /** اتصال مستقل بالتناوب: السباق بين اتصالات لا داخل اتصال واحد. */
  readonly client = (index: number): Db => {
    const client = this.clients[index % this.clients.length];
    if (client === undefined) throw new Error("لا اتصال بقاعدة الاختبار");
    return client;
  };

  readonly truncate = async (): Promise<void> => {
    await this.db.$executeRaw`
      TRUNCATE wallet_topups, wallet_ledger_entries, wallet_accounts, audit_logs, customers CASCADE`;
  };

  readonly reset = async (): Promise<void> => {
    await this.truncate();
    this.current = createHarness(this.db);
    const { clubId } = this;
    const customer = await this.db.customer.create({ data: { clubId, phoneE164: testPhone(1) } });
    this.customerId = customer.id;
    const wallet = { clubId, customerId: customer.id, currency: "SAR" };
    this.walletId = (await this.db.walletAccount.create({ data: wallet })).id;
  };

  /** شحن معلّق أُنشئ عند `TEST_NOW + atMinute` وجلسته عند المزوّد. */
  readonly openTopup = async (atMinute = 0): Promise<{ id: string; sessionId: string }> => {
    this.sequence += 1;
    const { clubId, customerId, walletId } = this;
    const createdAt = new Date(TEST_NOW.getTime() + atMinute * MINUTE_MS);
    const base = { clubId, customerId, walletId, amountMinor: TOPUP_AMOUNT, provider: "fake" };
    const { id } = await this.db.walletTopup.create({
      data: { ...base, idempotencyKey: `topup:test-${String(this.sequence)}`, createdAt },
    });
    const { sessionId } = this.harness.store.open({
      attemptId: id,
      orderReference: "TOPUP-TEST",
      amountMinor: TOPUP_AMOUNT,
      currency: "SAR",
      description: "شحن",
      successUrl: "http://127.0.0.1/ar/account",
      backUrl: "http://127.0.0.1/ar/account",
      expiresAt: new Date(createdAt.getTime() + SESSION_MINUTES * MINUTE_MS),
    });
    await this.db.walletTopup.update({
      where: { id },
      data: { providerSessionId: sessionId, updatedAt: createdAt },
    });
    return { id, sessionId };
  };

  readonly pay = (sessionId: string, input: FakePaymentInput = { state: "paid" }): string =>
    this.harness.store.addPayment(sessionId, input)?.paymentId ?? "";

  readonly balance = async (): Promise<number> =>
    (await this.db.walletAccount.findUniqueOrThrow({ where: { id: this.walletId } })).balanceMinor;

  readonly entries = (): Promise<number> =>
    this.db.walletLedgerEntry.count({ where: { walletId: this.walletId } });

  readonly statusOf = async (id: string): Promise<string> =>
    (await this.db.walletTopup.findUniqueOrThrow({ where: { id } })).status;

  readonly alerts = () =>
    this.db.auditLog.findMany({
      where: { entityType: "wallet_account" },
      orderBy: { createdAt: "asc" },
    });

  readonly webhook = (sessionId: string, client: Db = this.db) =>
    settleTopup({ ...this.harness.deps, db: client }, { sessionId, paymentId: null }, "webhook");
}

/** يسجّل التجهيز والتنظيف في ملف الاختبار الذي يستدعيه. */
export function useTopupWorld(): TopupWorld {
  const world = new TopupWorld();
  beforeAll(async () => {
    world.clients = createDbClients(CLIENTS);
    await resetCommerceTables(world.db);
    world.clubId = await createTestClub(world.db);
  });
  beforeEach(world.reset);
  afterAll(async () => {
    await world.truncate();
    await resetCommerceTables(world.db);
    await disconnectAll(world.clients);
  });
  return world;
}
