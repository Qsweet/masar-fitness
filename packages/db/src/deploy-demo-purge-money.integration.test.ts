import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createDb, creditWalletLedger, type Db } from "./index";
import { testDatabaseUrl, unwrap } from "./test-support/commerce-orders";
import {
  ACKNOWLEDGEMENTS,
  addPreviewOrder,
  addSeedMemberOrder,
  addTestModeOrder,
  buildDemoWorld,
  cleanDemoWorld,
  databaseDigest,
  newPlanOrder,
  PLAN_PRICE,
  purgeArguments,
  runTool,
  settleInTestMode,
  type DemoWorld,
} from "./test-support/demo-purge-fixtures";
import {
  addPreviewTopup,
  NO_OTHER_WORK,
  payFromWallet,
} from "./test-support/demo-purge-money-fixtures";
import { insertRawAttempt, setRawAttempt } from "./test-support/payments-fixtures";

/**
 * deploy/demo-purge.mjs والمال خارج مسار الطلب العادي (سيناريوهات المراجعة العدائية): حادثة دفع بلا
 * محاولة، محاولة حية بجانب محاولة اختبار، رصيد محفظة من شحنة معاينة يُصفَّر بقيد عكسي، وتمويل لا يثبت
 * يمنع التنظيف كله.
 */
const REFUSED = 20;
const TOPUP = 500_000;

let db: Db;
let world: DemoWorld;
let buyer: string;

const sql = (text: string) => db.$executeRawUnsafe(text);
const forced = (orders: number) => [
  "purge",
  `--expect-orders=${String(orders)}`,
  ...NO_OTHER_WORK,
  `--cutoff=${new Date().toISOString()}`,
  ...ACKNOWLEDGEMENTS,
];

async function expectBlocked(args: string[], message: string) {
  const before = await databaseDigest(db);
  const inventory = runTool(["inventory"]);
  expect(inventory.output).toContain("DO NOT PURGE");
  expect(inventory.output).not.toContain("purge arguments:");
  expect(inventory.code).toBe(REFUSED);
  const run = runTool(args);
  expect(run.output).toContain(message);
  expect(run.code).toBe(REFUSED);
  expect(await databaseDigest(db)).toBe(before);
}

beforeAll(() => {
  db = createDb(testDatabaseUrl());
});

beforeEach(async () => {
  world = await buildDemoWorld(db);
  const preview = await addPreviewOrder(db, world);
  await addSeedMemberOrder(db, world);
  buyer = (await db.order.findUniqueOrThrow({ where: { id: preview } })).customerId;
});

afterAll(async () => {
  await cleanDemoWorld(db, world);
  await db.$disconnect();
});

describe("دليل مال على الطلب", () => {
  it("محاولة حية بجانب محاولة الاختبار التي سوّت الطلب", async () => {
    // محاولة حية فشلت، ثم محاولة اختبار سوّت الطلب نفسه
    const orderId = await newPlanOrder(db, world);
    const live = await insertRawAttempt(db, {
      clubId: world.clubId,
      orderId,
      amountMinor: PLAN_PRICE,
      provider: "moyasar",
      providerMode: "live",
    });
    await setRawAttempt(
      db,
      live.id,
      "status = 'failed', failure_reason = 'declined', ended_at = created_at",
    );
    await settleInTestMode(db, orderId);
    expect(runTool(["inventory"]).output).toContain("attempts=2/live=1");
    await expectBlocked(forced(3), "live-mode payment attempt");
  });

  it("طلب لم يُدفع وانتهت مهلته وعليه حادثة دفع آجل بلا محاولة: مال قد حُصِّل", async () => {
    const orderId = await newPlanOrder(db, world);
    await sql(`INSERT INTO payment_incidents (id, club_id, order_id, kind, data, opened_at)
      VALUES (gen_random_uuid(), '${world.clubId}', '${orderId}', 'late_payment_not_payable',
        '{"provider":"tabby","reason":"tabby_order_not_payable"}', now())`);
    expect(runTool(["inventory"]).output).toContain("attempts=0/live=0/incidents=1");
    await expectBlocked(forced(3), "payment incident that is open or not tied to a test-mode");
    expect(await db.paymentIncident.count()).toBe(1);
    expect(await db.order.count()).toBe(3);
  });

  it("حادثة مفتوحة تمنع ولو لمحاولة اختبار، ومغلقة لمحاولة اختبار لا تمنع، وبلا محاولة تمنع دائمًا", async () => {
    const orderId = await addTestModeOrder(db, world);
    const attempt = await db.paymentAttempt.findFirstOrThrow({ where: { orderId } });
    const incident = async (attemptId: string | null) => {
      await sql(`INSERT INTO payment_incidents (id, club_id, order_id, attempt_id, kind, data, opened_at)
        VALUES (gen_random_uuid(), '${world.clubId}', '${orderId}',
          ${attemptId === null ? "NULL" : `'${attemptId}'`}, 'amount_mismatch', '{}', now())`);
    };
    const resolveAll = () =>
      sql(`UPDATE payment_incidents SET resolved_at = now(), resolution = 'dismissed',
        resolved_by = 'staff:test' WHERE resolved_at IS NULL`);
    await incident(attempt.id);
    expect(runTool(["inventory"]).output).toContain("DO NOT PURGE: 1 order(s)");
    await resolveAll();
    expect(runTool(["inventory"]).output).toContain("PURGE-ELIGIBLE: all 3 order(s)");
    await incident(null);
    await resolveAll();
    await expectBlocked(forced(3), "payment incident");
  });
});

describe("رصيد المحفظة التجريبي", () => {
  it("شحنة معاينة تُصفَّر بقيد عكسي: لا قيد يُحذف، والعدد والمجموع يؤكدهما المشغّل", async () => {
    const walletId = await addPreviewTopup(db, world.clubId, buyer, TOPUP);
    const inventory = runTool(["inventory"]).output;
    expect(inventory).toContain("[preview-funded: to be zeroed]");
    expect(inventory).toContain(`--expect-wallet-zeroing=1:${String(TOPUP)}`);
    const good = purgeArguments();
    const before = await databaseDigest(db);
    const wrong = good.map((arg) => (arg.startsWith("--expect-wallet") ? `${arg}1` : arg));
    const refused = runTool(wrong);
    expect(refused.output).toContain(
      "--expect-wallet-zeroing=1:5000001 but the database has 1:500000",
    );
    expect(refused.code).toBe(REFUSED);
    expect(await databaseDigest(db)).toBe(before);

    const run = runTool(good);
    expect(run.output).toContain("zero preview-funded wallets: 1 (500000 halalas");
    expect(run.output).toContain("COMMITTED");
    const wallet = await db.walletAccount.findUniqueOrThrow({ where: { id: walletId } });
    expect([wallet.balanceMinor, wallet.bonusBalanceMinor]).toEqual([0, 0]);
    const entries = await db.walletLedgerEntry.findMany({ orderBy: { createdAt: "asc" } });
    expect(entries.map((e) => [e.entryKind, e.amountMinor, e.balanceAfterMinor])).toEqual([
      ["topup_settled", TOPUP, TOPUP],
      ["admin_adjustment", -TOPUP, 0],
    ]);
    expect(await db.walletTopup.count()).toBe(1);
    // صف العميل يبقى (جواله وحده): المحفظة والدفتر يشيران إليه ولا يُحذفان
    expect(await db.customer.count({ where: { id: buyer } })).toBe(1);
    expect(await db.order.count()).toBe(0);
    const audit = await db.auditLog.findMany({ where: { action: "wallet.demo_balance_zeroed" } });
    expect(audit).toHaveLength(1);
    expect(JSON.stringify(audit[0]?.data)).not.toMatch(/\+9665/);
    const summary = await db.auditLog.findFirstOrThrow({ where: { action: "demo_data_purged" } });
    expect(summary.data).toMatchObject({ zeroed_wallets: 1, zeroed_minor: TOPUP });

    const after = runTool(["inventory"]).output;
    expect(after).toContain("[preview-funded: balance already 0]");
    expect(after).toContain("--expect-wallet-zeroing=0:0");
    expect(runTool(purgeArguments()).output).toContain("NOTHING TO PURGE");
  });

  it("طلب دُفع من محفظة تمويلها معاينة: تجريبي، والباقي من الرصيد يُصفَّر", async () => {
    await addPreviewTopup(db, world.clubId, buyer, TOPUP);
    const phone = (await db.customer.findUniqueOrThrow({ where: { id: buyer } })).phoneE164;
    const now = new Date();
    const orderId = await newPlanOrder(db, world, now, phone);
    await payFromWallet(db, orderId, now);
    const inventory = runTool(["inventory"]).output;
    expect(inventory).toContain("1 x preview-wallet");
    expect(inventory).toContain(`--expect-wallet-zeroing=1:${String(TOPUP - PLAN_PRICE)}`);
    expect(runTool(purgeArguments()).output).toContain("COMMITTED");
    expect(await db.order.count()).toBe(0);
    expect((await db.walletAccount.findFirstOrThrow()).balanceMinor).toBe(0);
    expect(await db.walletLedgerEntry.count()).toBe(3);
  });

  it("تمويل لا يثبت يمنع التنظيف كله: قيد بلا شحنة، رصيد من موظف، شحنة عند مزوّد حقيقي", async () => {
    const credit = (entryKind: "topup_settled" | "admin_adjustment", referenceType: string) =>
      creditWalletLedger(db, {
        clubId: world.clubId,
        customerId: buyer,
        entryKind,
        amountMinor: TOPUP,
        idempotencyKey: `test:${randomUUID()}`,
        referenceType,
        referenceId: randomUUID(),
      }).then(unwrap);
    await credit("topup_settled", "wallet_topup");
    await expectBlocked(forced(2), "wallet(s) hold funding that is not provably preview");
    world = await buildDemoWorld(db);
    buyer = (await db.order.findUniqueOrThrow({ where: { id: await addPreviewOrder(db, world) } }))
      .customerId;
    await credit("admin_adjustment", "admin_staff");
    await expectBlocked(forced(1), "not provably preview");
    world = await buildDemoWorld(db);
    buyer = (await db.order.findUniqueOrThrow({ where: { id: await addPreviewOrder(db, world) } }))
      .customerId;
    await addPreviewTopup(db, world.clubId, buyer, TOPUP);
    await sql(`UPDATE wallet_topups SET provider = 'moyasar', provider_payment_id = 'pay-1'`);
    await expectBlocked(forced(1), "not provably preview");
  });
});

describe("طلبات الزوار (lead_requests، القرار 162)", () => {
  /** صف تجربة بكل أعمدته وقيوده (جوال فريد لكل نادٍ) وصف استفسار بلا جوال: الجدول الحقيقي من ترحيله. */
  const trialRow = (mobile: string) => `INSERT INTO lead_requests
    (id, club_id, kind, name, mobile, locale, trial_goal, trial_slot, trial_code, trial_expires_at, created_at)
    VALUES (gen_random_uuid(), '${world.clubId}', 'trial', 'زائر', '${mobile}', 'ar', 'muscle', 'evening',
      'MSR-DAY-${mobile.slice(-4)}', now() + interval '7 days', now())`;
  const contactRow = () => `INSERT INTO lead_requests
    (id, club_id, kind, name, locale, interest, created_at)
    VALUES (gen_random_uuid(), '${world.clubId}', 'contact', 'زائرة', 'ar', 'rehab', now())`;

  it("الجدول الحقيقي: صفوفه تُحذف بعدد يؤكده المشغّل، وصف بعد الجرد يرفض", async () => {
    await sql(trialRow("+966555000222"));
    await sql(contactRow());
    const inventory = runTool(["inventory"]).output;
    expect(inventory).toContain("trial and contact requests (lead_requests): 2");
    expect(inventory).toContain("--expect-leads=2");
    expect(inventory).not.toContain("+966555000222");
    const args = purgeArguments();
    await sql(trialRow("+966555000333"));
    const stale = runTool(args);
    expect(stale.output).toContain("in lead_requests are newer than the cutoff");
    expect(stale.code).toBe(REFUSED);
    expect(runTool(purgeArguments()).output).toContain("COMMITTED");
    expect(await db.leadRequest.count()).toBe(0);
    // بعد التنظيف يطلب الجوال نفسه تجربة من جديد: الفريد الجزئي لا يبقى له أثر
    await sql(trialRow("+966555000222"));
    expect(await db.leadRequest.count()).toBe(1);
    await db.leadRequest.deleteMany();
  });

  it("قاعدة لم تستلم ترحيل الجدول بعد (حال الإنتاج قبل نشره): الجرد والتنظيف يعملان بلا الجدول", async () => {
    await sql("ALTER TABLE lead_requests RENAME TO lead_requests_not_yet_migrated");
    try {
      const inventory = runTool(["inventory"]).output;
      expect(inventory).toContain("--expect-leads=0");
      expect(runTool(purgeArguments()).output).toContain("COMMITTED");
    } finally {
      await sql("ALTER TABLE lead_requests_not_yet_migrated RENAME TO lead_requests");
    }
  });
});
