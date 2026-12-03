"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import {
  creditWalletLedger,
  debitWalletLedger,
  getOrCreateWalletAccount,
  inTransaction,
  readWalletSummary,
  settleInTransaction,
} from "@masar/db";
import { DomainError, WALLET_TOPUP_PRESETS_MINOR, err, ok } from "@masar/domain";
import type { Locale } from "@/i18n/locales";
import { readAuthenticatedCustomer, type AuthenticatedCustomer } from "@/server/account/session";
import { getDb } from "@/server/db";
import { dispatchOrderReceiptIfNeeded } from "@/server/messaging/order-receipt";
import { getPayments, type PaymentRuntime } from "@/server/payments/runtime";

const HALALA_PER_SAR = 100;
const TOPUP_EXPIRY_MS = 1_800_000;
const REF_SLICE = 8;

export interface WalletTopupOutcome {
  readonly ok: boolean;
  readonly redirectUrl: string | null;
  readonly message: string;
}

export interface WalletOrderPayOutcome {
  readonly ok: boolean;
  readonly message: string;
}

function isAllowedPreset(amountMinor: number): boolean {
  return (WALLET_TOPUP_PRESETS_MINOR as readonly number[]).includes(amountMinor);
}

async function startGatewayTopup(
  payments: PaymentRuntime,
  auth: AuthenticatedCustomer,
  walletId: string,
  amountMinor: number,
  idempotencyKey: string,
  isArabic: boolean,
): Promise<WalletTopupOutcome> {
  const db = getDb();
  const topup = await db.walletTopup.create({
    data: {
      clubId: auth.clubId,
      customerId: auth.customerId,
      walletId,
      amountMinor,
      currency: "SAR",
      status: "pending",
      provider: payments.deps.provider.id,
      idempotencyKey,
    },
    select: { id: true },
  });
  const base = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://masaralabtal.com").replace(/\/$/, "");
  const accountUrl = `${base}/${isArabic ? "ar" : "en"}/account`;
  const hosted = await payments.deps.provider.createHostedPayment({
    attemptId: topup.id,
    orderReference: `TOPUP-${topup.id.slice(0, REF_SLICE).toUpperCase()}`,
    description: isArabic ? "شحن محفظة مسار الأبطال" : "Masar Al-Abtal Wallet Top-up",
    amountMinor,
    currency: "SAR",
    successUrl: accountUrl,
    backUrl: accountUrl,
    expiresAt: new Date(Date.now() + TOPUP_EXPIRY_MS),
  });
  if (!hosted.ok) {
    return {
      ok: false,
      redirectUrl: null,
      message: isArabic ? "تعذّر فتح بوابة الدفع حاليًا." : "Unable to start gateway session.",
    };
  }
  await db.walletTopup.update({
    where: { id: topup.id },
    data: { providerSessionId: hosted.value.sessionId },
  });
  return { ok: true, redirectUrl: hosted.value.redirectUrl, message: "" };
}

async function settlePreviewTopup(
  auth: AuthenticatedCustomer,
  walletId: string,
  amountMinor: number,
  idempotencyKey: string,
  isArabic: boolean,
): Promise<WalletTopupOutcome> {
  const db = getDb();
  const now = new Date();
  const topup = await db.walletTopup.create({
    data: {
      clubId: auth.clubId,
      customerId: auth.customerId,
      walletId,
      amountMinor,
      currency: "SAR",
      status: "settled",
      provider: "preview",
      idempotencyKey,
      settledAt: now,
    },
    select: { id: true },
  });
  await creditWalletLedger(db, {
    clubId: auth.clubId,
    customerId: auth.customerId,
    entryKind: "topup_settled",
    amountMinor,
    idempotencyKey,
    referenceType: "wallet_topup",
    referenceId: topup.id,
    note: "شحن محفظة (معاينة)",
  });
  revalidatePath("/ar/account");
  revalidatePath("/en/account");
  const sar = String(amountMinor / HALALA_PER_SAR);
  return {
    ok: true,
    redirectUrl: null,
    message: isArabic
      ? `تم شحن ${sar} ر.س في محفظتك بنجاح.`
      : `${sar} SAR has been credited to your wallet.`,
  };
}

/** ينشئ طلب شحن محفظة حقيقي عبر Moyasar (أو تسوية معاينة عند الاختبار). */
export async function createWalletTopupAction(
  amountMinor: number,
  isArabic: boolean,
): Promise<WalletTopupOutcome> {
  if (!isAllowedPreset(amountMinor)) {
    return {
      ok: false,
      redirectUrl: null,
      message: isArabic ? "مبلغ الشحن غير صالح." : "Invalid top-up amount.",
    };
  }
  const auth = await readAuthenticatedCustomer();
  if (auth === null) {
    return {
      ok: false,
      redirectUrl: null,
      message: isArabic ? "يرجى تسجيل الدخول أولًا." : "Please sign in first.",
    };
  }
  const wallet = await getOrCreateWalletAccount(getDb(), auth.clubId, auth.customerId);
  const idempotencyKey = `topup:${randomUUID()}`;
  const payments = getPayments();
  if (payments !== null && payments.deps.provider.id !== "fake") {
    return startGatewayTopup(payments, auth, wallet.id, amountMinor, idempotencyKey, isArabic);
  }
  if (process.env.SITE_INDEXABLE === "true") {
    return {
      ok: false,
      redirectUrl: null,
      message: isArabic
        ? "يمكنك شحن رصيد محفظتك عبر استقبال النادي، وسيُتاح الشحن الفوري أونلاين فور تفعيل البوابة."
        : "Top up at club reception; online top-up activates once the live gateway is enabled.",
    };
  }
  return settlePreviewTopup(auth, wallet.id, amountMinor, idempotencyKey, isArabic);
}

async function settleOrderFromWalletTx(input: {
  readonly walletId: string;
  readonly orderId: string;
  readonly reference: string;
  readonly totalMinor: number;
  readonly currency: string;
  readonly now: Date;
}): Promise<boolean> {
  const result = await inTransaction(getDb(), async (tx) => {
    const debit = await debitWalletLedger(tx, {
      walletId: input.walletId,
      orderTotalMinor: input.totalMinor,
      orderId: input.orderId,
      idempotencyKey: `wallet-order:${input.orderId}`,
      note: `سداد الطلب ${input.reference}`,
    });
    if (!debit.ok) return debit;
    const paid = await settleInTransaction(tx, {
      orderId: input.orderId,
      payment: {
        provider: "masar_wallet",
        providerPaymentId: `wallet:${input.orderId}`,
        amountMinor: input.totalMinor,
        currency: input.currency,
      },
      actor: "system",
      now: input.now,
    });
    if (!paid.ok) return err(new DomainError("conflict", "wallet.settlement_failed"));
    return ok(true);
  });
  return result.ok;
}

async function loadPayableOrder(publicToken: string, customerId: string, now: Date) {
  const order = await getDb().order.findUnique({
    where: { publicToken },
    select: {
      id: true,
      customerId: true,
      reference: true,
      status: true,
      expiresAt: true,
      totalMinor: true,
      currency: true,
    },
  });
  if (order?.customerId !== customerId || order.status !== "pending_payment" || order.expiresAt <= now) {
    return null;
  }
  return order;
}

function pickText(isArabic: boolean, ar: string, en: string): string {
  return isArabic ? ar : en;
}

/** يسدّد طلبًا معلّقًا بالكامل من رصيد المحفظة داخل معاملة واحدة ذرّية. */
export async function payOrderWithWalletAction(
  publicToken: string,
  locale: Locale,
): Promise<WalletOrderPayOutcome> {
  const isArabic = locale === "ar";
  const auth = await readAuthenticatedCustomer();
  if (auth === null) {
    return { ok: false, message: pickText(isArabic, "يرجى تسجيل الدخول أولًا.", "Please sign in first.") };
  }
  const now = new Date();
  const order = await loadPayableOrder(publicToken, auth.customerId, now);
  if (order === null) {
    return {
      ok: false,
      message: pickText(isArabic, "هذا الطلب غير متاح للسداد حاليًا.", "This order is not payable right now."),
    };
  }
  const summary = await readWalletSummary(getDb(), auth.customerId);
  const spendable = summary === null ? 0 : summary.balanceMinor + summary.bonusBalanceMinor;
  if (summary === null || spendable < order.totalMinor) {
    return {
      ok: false,
      message: pickText(isArabic, "رصيد المحفظة غير كافٍ لسداد كامل الطلب.", "Insufficient wallet balance."),
    };
  }
  const settled = await settleOrderFromWalletTx({
    walletId: summary.walletId,
    orderId: order.id,
    reference: order.reference,
    totalMinor: order.totalMinor,
    currency: order.currency,
    now,
  });
  if (!settled) {
    return {
      ok: false,
      message: pickText(isArabic, "تعذّر إتمام السداد من المحفظة.", "Could not complete wallet payment."),
    };
  }
  await dispatchOrderReceiptIfNeeded(order.id);
  revalidatePath(`/${locale}/checkout/orders/${publicToken}`);
  revalidatePath(`/${locale}/account`);
  return {
    ok: true,
    message: pickText(
      isArabic,
      `تم سداد الطلب ${order.reference} من محفظة مسار بنجاح!`,
      `Order ${order.reference} paid from Masar Wallet!`,
    ),
  };
}
