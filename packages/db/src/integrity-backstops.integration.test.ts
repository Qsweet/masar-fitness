import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, creditWalletLedger, type Db } from "./index";
import {
  createDbClients,
  createTestClub,
  disconnectAll,
  resetCommerceTables,
  testDatabaseUrl,
  testPhone,
} from "./test-support";

/** ترحيل 20261226130000: الإدراج هنا خام عمدًا، فيتجاوز أقفال الكود ويختبر القاعدة وحدها. */
const CAP = 3;
const PARALLEL = 20;

let db: Db;
let clubId: string;
let partnerId: string;
let customerIds: string[];

async function clearPartnerAndWalletRows(): Promise<void> {
  await db.$executeRaw`TRUNCATE partner_sessions, partner_redemptions, partner_code_pool, partner_offers, partners,
    wallet_topups, wallet_ledger_entries, wallet_accounts`;
}

beforeAll(async () => {
  db = createDb(testDatabaseUrl());
  await clearPartnerAndWalletRows();
  await resetCommerceTables(db);
  clubId = await createTestClub(db);
  partnerId = (
    await db.partner.create({
      data: {
        clubId,
        slug: "backstop",
        nameAr: "شريك",
        nameEn: "Partner",
        category: "coffee",
      },
    })
  ).id;
  await db.customer.createMany({
    data: Array.from({ length: PARALLEL }, (_, index) => ({
      clubId,
      phoneE164: testPhone(index + 1),
    })),
  });
  customerIds = (await db.customer.findMany({ where: { clubId } })).map(({ id }) => id);
});

afterAll(async () => {
  await clearPartnerAndWalletRows();
  await resetCommerceTables(db);
  await db.$disconnect();
});

async function createOffer(maxRedemptions: number | null): Promise<string> {
  const offer = await db.partnerOffer.create({
    data: {
      partnerId,
      titleAr: "عرض",
      titleEn: "Offer",
      subtitleAr: "وصف",
      subtitleEn: "Summary",
      benefitKind: "free_item",
      benefitLabelAr: "هدية",
      benefitLabelEn: "Gift",
      redemptionMode: "shared_code",
      maxRedemptions,
    },
  });
  return offer.id;
}

function insertRedemption(client: Db, offerId: string, customerId: string) {
  return client.partnerRedemption.create({ data: { offerId, customerId, periodKey: "2026-12" } });
}

describe("T14: سقف عرض الشريك في القاعدة", () => {
  it("20 إدراجًا خامًا متوازيًا من 5 مجمّعات بسقف 3: ثلاثة صفوف بالضبط", async () => {
    const offerId = await createOffer(CAP);
    const clients = createDbClients(5);
    try {
      const results = await Promise.allSettled(
        customerIds.map((customerId, index) =>
          insertRedemption(clients[index % clients.length] ?? db, offerId, customerId),
        ),
      );
      expect(results.filter(({ status }) => status === "fulfilled")).toHaveLength(CAP);
      for (const result of results) {
        if (result.status === "rejected") {
          expect(String(result.reason)).toContain("partner_offer_redemption_limit");
        }
      }
    } finally {
      await disconnectAll(clients);
    }
    expect(await db.partnerRedemption.count({ where: { offerId } })).toBe(CAP);
  });

  it("عرض بلا سقف لا يتأثر", async () => {
    const offerId = await createOffer(null);
    await Promise.all(customerIds.map((id) => insertRedemption(db, offerId, id)));
    expect(await db.partnerRedemption.count({ where: { offerId } })).toBe(PARALLEL);
  });
});

describe("T15 وT16: رصيد المحفظة ودفترها", () => {
  function entry(walletId: string, balanceAfterMinor: number) {
    return {
      walletId,
      entryKind: "topup_settled",
      amountMinor: 1_000,
      balanceAfterMinor,
      idempotencyKey: randomUUID(),
    };
  }

  async function credit(customerId: string, amountMinor: number) {
    const result = await creditWalletLedger(db, {
      clubId,
      customerId,
      entryKind: "topup_settled",
      amountMinor,
      idempotencyKey: randomUUID(),
    });
    expect(result.ok).toBe(true);
    return db.walletAccount.findUniqueOrThrow({ where: { customerId } });
  }

  it("المسار الطبيعي يمر، والقيد الكاذب وتعديل الرصيد بلا قيد مرفوضان", async () => {
    const wallet = await credit(customerIds[0] ?? "", 5_000);
    expect(wallet.balanceMinor).toBe(5_000);
    await expect(db.walletLedgerEntry.create({ data: entry(wallet.id, 9_000) })).rejects.toThrow(
      "wallet_ledger_balance_mismatch",
    );
    await expect(
      db.walletAccount.update({ where: { id: wallet.id }, data: { balanceMinor: 9_000 } }),
    ).rejects.toThrow("wallet_balance_without_entry");
    const after = await db.walletAccount.findUniqueOrThrow({ where: { id: wallet.id } });
    expect(after.balanceMinor).toBe(5_000);
  });

  it("محفظة مختلّة من قبل الترحيل تبقى تقبل الشحن", async () => {
    const customerId = customerIds[1] ?? "";
    const wallet = await credit(customerId, 2_000);
    // خلل قديم: رصيد لا يساوي مجموع القيود، كُتب قبل وجود المحفّز
    await db.$transaction([
      db.$executeRaw`ALTER TABLE wallet_accounts DISABLE TRIGGER wallet_balance_requires_entry`,
      db.$executeRaw`UPDATE wallet_accounts SET balance_minor = 7777 WHERE id = ${wallet.id}::uuid`,
      db.$executeRaw`ALTER TABLE wallet_accounts ENABLE TRIGGER wallet_balance_requires_entry`,
    ]);
    expect((await credit(customerId, 1_000)).balanceMinor).toBe(8_777);
  });

  it("إشارة القيد من نوعه", async () => {
    const wallet = await credit(customerIds[2] ?? "", 1_000);
    const row = entry(wallet.id, 1_000);
    await expect(
      db.walletLedgerEntry.create({ data: { ...row, entryKind: "order_debit" } }),
    ).rejects.toThrow("wallet_ledger_entry_sign");
    await expect(
      db.walletLedgerEntry.create({ data: { ...row, amountMinor: -1_000 } }),
    ).rejects.toThrow("wallet_ledger_entry_sign");
  });
});

describe("قيود الحالة والمراجع", () => {
  it("شحن settled بلا وقت، واستفادة redeemed بلا وقت: مرفوضان", async () => {
    const customerId = customerIds[3] ?? "";
    const wallet = await db.walletAccount.create({ data: { clubId, customerId } });
    await expect(
      db.walletTopup.create({
        data: {
          clubId,
          customerId,
          walletId: wallet.id,
          amountMinor: 5_000,
          status: "settled",
          provider: "test",
          idempotencyKey: randomUUID(),
        },
      }),
    ).rejects.toThrow("wallet_topups_settled_state");
    const offerId = await createOffer(null);
    await expect(
      db.partnerRedemption.create({
        data: { offerId, customerId, periodKey: "once", status: "redeemed" },
      }),
    ).rejects.toThrow("partner_redemptions_redeemed_state");
  });

  it("كود المخزون: لا مطالبة بلا عميل موجود", async () => {
    const offerId = await createOffer(null);
    await expect(
      db.partnerCodePool.create({ data: { offerId, code: "A1", claimedAt: new Date() } }),
    ).rejects.toThrow("partner_code_pool_claim_complete");
    await expect(
      db.partnerCodePool.create({
        data: { offerId, code: "A2", claimedAt: new Date(), claimedByCustomerId: randomUUID() },
      }),
    ).rejects.toMatchObject({ code: "P2003" });
  });
});

describe("مهل الاتصال (EA-081)", () => {
  it("اتصال التطبيق بسقف للجملة ولخمول المعاملة", async () => {
    const rows = await db.$queryRaw<{ statement: string; idle: string }[]>`
      SELECT current_setting('statement_timeout') AS statement,
        current_setting('idle_in_transaction_session_timeout') AS idle`;
    expect(rows[0]).toEqual({ statement: "30s", idle: "30s" });
  });
});
