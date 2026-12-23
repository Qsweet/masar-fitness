import { randomUUID } from "node:crypto";
import { createDb, creditWalletLedger, type Db } from "@masar/db";
import {
  createTestClub,
  createTestStaff,
  resetCommerceTables,
  testDatabaseUrl,
  testPhone,
  unwrap,
  type TestStaff,
} from "@masar/db/test-support";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * إضافة الرصيد الإدارية على قاعدة حقيقية (DB-08، SEC-09، P1-3): الإرسال المكرر بالمعرّف نفسه قيد
 * واحد وسطر تدقيق واحد، وسطر التدقيق يجتاز قيود `audit_logs` الفعلية (لا تظهر في اختبارات الوحدة)،
 * والقيد والتدقيق في معاملة واحدة: فشل التدقيق يتراجع عن الرصيد.
 */
const SAR = 100;
let db: Db;
let staff: TestStaff;
let customerId = "";
let phoneIndex = 500;

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/server/db", () => ({ getDb: () => db }));
const requireStaff = vi.fn(() => Promise.resolve({ staff }));
/** معرّف بحروف كبيرة: يقبله قيد المحفظة ويرفضه قيد `audit_logs_actor_known`، فيفشل التدقيق وحده. */
const AUDIT_REJECTED_STAFF_ID = "AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA";
vi.mock("@/server/admin/guard", () => ({ requireStaff }));

const { creditCustomerWalletAction } = await import("./sales-wallet");

beforeAll(async () => {
  db = createDb(testDatabaseUrl());
  await resetCommerceTables(db);
  const clubId = await createTestClub(db);
  staff = await createTestStaff(db, clubId, { role: "owner" });
});

beforeEach(async () => {
  phoneIndex += 1;
  const customer = await db.customer.create({
    data: { clubId: staff.clubId, phoneE164: testPhone(phoneIndex) },
    select: { id: true },
  });
  customerId = customer.id;
});

afterAll(async () => {
  await db.$executeRaw`TRUNCATE wallet_topups, wallet_ledger_entries, wallet_accounts CASCADE`;
  await resetCommerceTables(db);
  await db.$disconnect();
});

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries({ customerId, ...fields })) {
    data.set(key, value);
  }
  return data;
}

async function wallet() {
  const account = await db.walletAccount.findUnique({
    where: { customerId },
    include: { entries: true },
  });
  return {
    balanceMinor: account?.balanceMinor ?? 0,
    bonusMinor: account?.bonusBalanceMinor ?? 0,
    entries: account?.entries.length ?? 0,
  };
}

function audits() {
  return db.auditLog.findMany({
    where: { entityType: "wallet_account", entityId: customerId, action: "wallet.admin_credited" },
  });
}

describe("creditCustomerWalletAction", () => {
  it("يضيف الرصيد ويكتب سطر تدقيق يجتاز قيود القاعدة باسم الموظف", async () => {
    const requestId = randomUUID();
    const result = await creditCustomerWalletAction(form({ amountSar: "500", requestId }));
    expect(result.ok).toBe(true);
    expect(requireStaff).toHaveBeenCalledWith("orders.settle");
    expect(await wallet()).toEqual({ balanceMinor: 500 * SAR, bonusMinor: 0, entries: 1 });
    const rows = await audits();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.actor).toBe(`staff:${staff.id}`);
    expect(rows[0]?.data).toMatchObject({
      amountMinor: 500 * SAR,
      creditType: "balance",
      requestId,
    });
  });

  it("الإرسال المكرر بالمعرّف نفسه: قيد واحد وسطر تدقيق واحد", async () => {
    const fields = { amountSar: "500", requestId: randomUUID() };
    expect((await creditCustomerWalletAction(form(fields))).ok).toBe(true);
    const again = await creditCustomerWalletAction(form(fields));
    expect(again.ok).toBe(true);
    expect(again.message).toContain("سبق تنفيذ");
    expect(await wallet()).toEqual({ balanceMinor: 500 * SAR, bonusMinor: 0, entries: 1 });
    expect(await audits()).toHaveLength(1);
  });

  it("فشل كتابة التدقيق يتراجع عن الرصيد والقيد، وإعادة الإرسال بعدها تضيف مرة واحدة", async () => {
    const fields = { amountSar: "200", requestId: randomUUID() };
    requireStaff.mockResolvedValueOnce({ staff: { ...staff, id: AUDIT_REJECTED_STAFF_ID } });
    await expect(creditCustomerWalletAction(form(fields))).rejects.toThrow(
      /audit_logs_actor_known/,
    );
    expect(await wallet()).toEqual({ balanceMinor: 0, bonusMinor: 0, entries: 0 });
    expect(await audits()).toHaveLength(0);
    expect((await creditCustomerWalletAction(form(fields))).ok).toBe(true);
    expect(await wallet()).toEqual({ balanceMinor: 200 * SAR, bonusMinor: 0, entries: 1 });
    expect(await audits()).toHaveLength(1);
  });

  it.each([{}, { requestId: "" }, { requestId: "not-a-uuid" }])(
    "يرفض الإرسال بلا معرّف صالح %j بلا أي كتابة",
    async (extra) => {
      const result = await creditCustomerWalletAction(form({ amountSar: "100", ...extra }));
      expect(result.ok).toBe(false);
      expect(await wallet()).toEqual({ balanceMinor: 0, bonusMinor: 0, entries: 0 });
      expect(await audits()).toHaveLength(0);
    },
  );

  it("قيد قديم اعتُمد بلا سطر تدقيق: إعادته لا تضيف رصيدًا وتكتب السطر الناقص", async () => {
    const requestId = randomUUID();
    unwrap(
      await creditWalletLedger(db, {
        clubId: staff.clubId,
        customerId,
        entryKind: "admin_adjustment",
        amountMinor: 300 * SAR,
        idempotencyKey: `admin-wallet:${staff.id}:${requestId}`,
      }),
    );
    expect(await audits()).toHaveLength(0);
    expect((await creditCustomerWalletAction(form({ amountSar: "300", requestId }))).ok).toBe(true);
    expect(await wallet()).toEqual({ balanceMinor: 300 * SAR, bonusMinor: 0, entries: 1 });
    expect(await audits()).toHaveLength(1);
  });

  it("إرسالان بمعرّفين مختلفين عمليتان مستقلتان، والمكافأة في رصيدها", async () => {
    await creditCustomerWalletAction(form({ amountSar: "100", requestId: randomUUID() }));
    const bonus = { amountSar: "50", creditType: "bonus", requestId: randomUUID() };
    await creditCustomerWalletAction(form(bonus));
    expect(await wallet()).toEqual({ balanceMinor: 100 * SAR, bonusMinor: 50 * SAR, entries: 2 });
    expect(await audits()).toHaveLength(2);
  });

  it.each(["1.5", "0", "10001", "abc"])("يرفض المبلغ %s بلا أي كتابة", async (amountSar) => {
    const result = await creditCustomerWalletAction(form({ amountSar, requestId: randomUUID() }));
    expect(result.ok).toBe(false);
    expect(await wallet()).toEqual({ balanceMinor: 0, bonusMinor: 0, entries: 0 });
    expect(await audits()).toHaveLength(0);
  });

  it("عميل من نادٍ آخر: يُرفض", async () => {
    const otherClub = await createTestClub(db);
    const other = await db.customer.create({
      data: { clubId: otherClub, phoneE164: testPhone(phoneIndex) },
      select: { id: true },
    });
    const data = form({ amountSar: "100", requestId: randomUUID() });
    data.set("customerId", other.id);
    expect((await creditCustomerWalletAction(data)).ok).toBe(false);
    expect(await db.walletAccount.count({ where: { customerId: other.id } })).toBe(0);
  });
});
