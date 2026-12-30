"use server";

import { RIYAL_SIGN } from "@/i18n/format";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { creditWalletLedger, getOrCreateWalletAccount } from "@masar/db";
import { WALLET_TOPUP_PRESETS_MINOR } from "@masar/domain";
import type { Locale } from "@/i18n/locales";
import { readAuthenticatedCustomer, type AuthenticatedCustomer } from "@/server/account/session";
import { logCheckoutFailure } from "@/server/checkout/failure";
import { getDb } from "@/server/db";
import { getEnv } from "@/server/env";
import { dispatchOrderReceiptIfNeeded } from "@/server/messaging/order-receipt";
import { getPayments, type PaymentRuntime } from "@/server/payments/runtime";
import { previewShortcutsAllowed } from "@/server/preview-mode";
import { payOrderFromWalletRefreshing } from "./pay-order-refresh";
import { walletTopupOpen } from "./topup-open";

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
  const base = getEnv().SITE_URL;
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
      ? `تم شحن ${sar}\u00a0${RIYAL_SIGN} في محفظتك بنجاح.`
      : `${RIYAL_SIGN}\u00a0${sar} has been credited to your wallet.`,
  };
}

function topupRefusal(amountMinor: number, isArabic: boolean): string | null {
  if (!walletTopupOpen()) {
    return isArabic ? "شحن المحفظة غير متاح الآن." : "Wallet top-up is not available now.";
  }
  if (!isAllowedPreset(amountMinor)) {
    return isArabic ? "مبلغ الشحن غير صالح." : "Invalid top-up amount.";
  }
  return null;
}

/** ينشئ طلب شحن محفظة حقيقي عبر Moyasar (أو تسوية معاينة عند الاختبار). */
export async function createWalletTopupAction(
  amountMinor: number,
  isArabic: boolean,
): Promise<WalletTopupOutcome> {
  const refusal = topupRefusal(amountMinor, isArabic);
  if (refusal !== null) {
    return { ok: false, redirectUrl: null, message: refusal };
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
  // الشحن بلا دفع اختصار معاينة: لا يُفتح إلا بدليل صريح على بيئة غير حقيقية (يفشل مغلقًا).
  if (!previewShortcutsAllowed()) {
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

function pickText(isArabic: boolean, ar: string, en: string): string {
  return isArabic ? ar : en;
}

/** نص الرفض الظاهر للعميل بحسب سبب الرفض. المحاولة الحيّة عند بوابة تُذكر صراحةً ليكملها أو ينتظر مهلتها. */
function payFailureText(reason: string, isArabic: boolean): string {
  switch (reason) {
    case "order.not_payable":
      return pickText(
        isArabic,
        "هذا الطلب غير متاح للسداد حاليًا.",
        "This order is not payable right now.",
      );
    case "payment.attempt_in_progress":
      return pickText(
        isArabic,
        "لهذا الطلب عملية دفع مفتوحة عند بوابة الدفع. أكملها هناك، أو انتظر انتهاء مهلتها ثم ادفع من المحفظة.",
        "This order has an open gateway payment. Complete it there, or wait for it to expire before paying from the wallet.",
      );
    case "wallet.insufficient_balance":
      return pickText(
        isArabic,
        "رصيد المحفظة غير كافٍ لسداد كامل الطلب.",
        "Insufficient wallet balance.",
      );
    default:
      return pickText(
        isArabic,
        "تعذّر إتمام السداد من المحفظة.",
        "Could not complete wallet payment.",
      );
  }
}

/** الإيصال أثر جانبي بعد اعتماد السداد: عطله يُسجَّل ولا يُظهر للعميل فشلًا لدفعة نجحت. */
async function sendReceiptSafely(orderId: string): Promise<void> {
  try {
    await dispatchOrderReceiptIfNeeded(orderId);
  } catch (error) {
    logCheckoutFailure("payment.wallet_receipt_failed", error);
  }
}

/** يسدّد طلبًا معلّقًا بالكامل من رصيد المحفظة داخل معاملة واحدة ذرّية (انظر `payOrderFromWalletRefreshing`). */
export async function payOrderWithWalletAction(
  publicToken: string,
  locale: Locale,
): Promise<WalletOrderPayOutcome> {
  const isArabic = locale === "ar";
  const auth = await readAuthenticatedCustomer();
  if (auth === null) {
    return {
      ok: false,
      message: pickText(isArabic, "يرجى تسجيل الدخول أولًا.", "Please sign in first."),
    };
  }
  const paid = await payOrderFromWalletRefreshing(getDb(), {
    publicToken,
    customerId: auth.customerId,
    now: new Date(),
  });
  if (!paid.ok) {
    return { ok: false, message: payFailureText(paid.error.reason, isArabic) };
  }
  await sendReceiptSafely(paid.value.orderId);
  revalidatePath(`/${locale}/checkout/orders/${publicToken}`);
  revalidatePath(`/${locale}/account`);
  return {
    ok: true,
    message: pickText(
      isArabic,
      `تم سداد الطلب ${paid.value.reference} من محفظة مسار بنجاح!`,
      `Order ${paid.value.reference} paid from Masar Wallet!`,
    ),
  };
}
