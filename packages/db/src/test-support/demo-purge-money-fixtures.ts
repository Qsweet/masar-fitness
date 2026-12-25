/**
 * مال خارج الطلبات لاختبارات deploy/demo-purge.mjs: شحنة محفظة كما يكتبها `settlePreviewTopup`
 * (apps/web/src/server/wallet/actions.ts)، وسداد طلب من المحفظة كما يكتبه `payOrderFromWallet`
 * (apps/web/src/server/wallet/pay-order.ts)، وتشغيل الأداة دون حجز الاختبار ليُتدخَّل أثناء عملها.
 */
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import type { Db } from "../client";
import { settleInTransaction } from "../commerce";
import { inTransaction } from "../commerce/transaction";
import { creditWalletLedger, debitWalletLedger, getOrCreateWalletAccount } from "../wallet/ledger";
import { testDatabaseUrl, unwrap } from "./commerce-orders";

const SCRIPT = fileURLToPath(new URL("../../../../deploy/demo-purge.mjs", import.meta.url));
const WALLET_PROVIDER = "masar_wallet";
/** أعداد لا تُفحص: الطلب غير المثبت يرفض قبل الوصول إليها. */
export const NO_OTHER_WORK = [
  "--expect-customers=0",
  "--expect-leads=0",
  "--expect-wallet-zeroing=0:0",
];

/** شحنة معاينة: صف `wallet_topups` بمزوّد `preview` مسوّى، ثم قيد `topup_settled` يشير إليه. */
export async function addPreviewTopup(
  db: Db,
  clubId: string,
  customerId: string,
  amountMinor: number,
): Promise<string> {
  const wallet = await getOrCreateWalletAccount(db, clubId, customerId);
  const idempotencyKey = `preview-topup:${randomUUID()}`;
  const topup = await db.walletTopup.create({
    data: {
      clubId,
      customerId,
      walletId: wallet.id,
      amountMinor,
      currency: "SAR",
      status: "settled",
      provider: "preview",
      idempotencyKey,
      settledAt: new Date(),
    },
    select: { id: true },
  });
  unwrap(
    await creditWalletLedger(db, {
      clubId,
      customerId,
      entryKind: "topup_settled",
      amountMinor,
      idempotencyKey,
      referenceType: "wallet_topup",
      referenceId: topup.id,
      note: "شحن محفظة (معاينة)",
    }),
  );
  return wallet.id;
}

/** سداد طلب معلّق من المحفظة: قيد الخصم ثم التسوية في معاملة واحدة، بمعرّفات الكود الحقيقي. */
export async function payFromWallet(db: Db, orderId: string, now: Date): Promise<void> {
  const order = await db.order.findUniqueOrThrow({
    where: { id: orderId },
    select: { customerId: true, totalMinor: true, currency: true, reference: true },
  });
  const wallet = await db.walletAccount.findUniqueOrThrow({
    where: { customerId: order.customerId },
    select: { id: true },
  });
  const paid = await inTransaction(db, async (tx) => {
    const debit = await debitWalletLedger(tx, {
      walletId: wallet.id,
      orderTotalMinor: order.totalMinor,
      orderId,
      idempotencyKey: `wallet-order:${orderId}`,
      note: `سداد الطلب ${order.reference}`,
    });
    if (!debit.ok) return debit;
    return settleInTransaction(tx, {
      orderId,
      payment: {
        provider: WALLET_PROVIDER,
        providerPaymentId: `wallet:${orderId}`,
        amountMinor: order.totalMinor,
        currency: order.currency,
      },
      actor: "system",
      now,
      withoutReceipt: true,
    });
  });
  unwrap(paid);
}

export interface ToolRun {
  readonly code: number | null;
  readonly output: string;
}

/** يشغّل الأداة ولا ينتظرها: الاختبار يتدخل في القاعدة أثناء عملها ثم ينتظر `done`. */
export function startTool(args: readonly string[]): Promise<ToolRun> {
  const child = spawn(process.execPath, [SCRIPT, ...args], {
    env: { PATH: process.env.PATH ?? "", DATABASE_URL: testDatabaseUrl() },
  });
  let output = "";
  child.stdout.on("data", (chunk: Buffer) => (output += chunk.toString("utf8")));
  child.stderr.on("data", (chunk: Buffer) => (output += chunk.toString("utf8")));
  return new Promise((resolve) => {
    child.on("close", (code) => {
      resolve({ code, output });
    });
  });
}
