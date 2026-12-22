import { logger } from "../logger";
import "server-only";
import { creditWalletLedger } from "@masar/db";
import type { ProviderPaymentSnapshot } from "@masar/domain";
import { getPayments, type PaymentRuntime } from "./runtime";

export type WalletTopupSettlementResult =
  | { readonly kind: "settled"; readonly topupId: string }
  | { readonly kind: "already_settled"; readonly topupId: string }
  | { readonly kind: "not_found" }
  | { readonly kind: "not_paid" }
  | { readonly kind: "provider_error" }
  /** الدفعة مؤكدة لكن قيد الدفتر رُفض: الشحن يبقى `pending` ليُعاد تسويته، لا يُعلَّم مسوّى بلا رصيد. */
  | { readonly kind: "ledger_error" };

/**
 * يتحقق من وجود دفعة `paid` مطابقة تمامًا للمبلغ والعملة وبلا كوبون خارجي في لقطة المزوّد.
 * دالة نقية قابلة للاختبار المباشر دون قاعدة بيانات.
 */
export function findMatchingPaidTopupPayment(
  payments: readonly ProviderPaymentSnapshot[],
  expectedAmountMinor: number,
  expectedCurrency: string,
): ProviderPaymentSnapshot | null {
  for (const payment of payments) {
    if (
      payment.state === "paid" &&
      payment.amountMinor === expectedAmountMinor &&
      payment.currency === expectedCurrency &&
      !payment.couponApplied
    ) {
      return payment;
    }
  }
  return null;
}

async function resolveSessionId(
  payments: PaymentRuntime,
  sessionId: string | null,
  paymentId: string | null,
): Promise<string | null> {
  if (sessionId !== null) return sessionId;
  if (paymentId === null) return null;
  const looked = await payments.deps.provider.fetchPaymentSession(paymentId);
  return looked.ok ? looked.value : null;
}

/**
 * يسوّي طلب شحن محفظة (`wallet_topups`) بقراءة خادمية موثوقة من المزوّد (`fetchSession`).
 * محمي من التكرار مزدوجًا: بقفل حالة `status = "pending"` وبمفتاح `idempotencyKey` في دفتر الأستاذ.
 */
export async function settleWalletTopupFromProvider(
  payments: PaymentRuntime,
  rawSessionId: string | null,
  rawPaymentId: string | null,
): Promise<WalletTopupSettlementResult> {
  const { db, provider } = payments.deps;
  const sessionId = await resolveSessionId(payments, rawSessionId, rawPaymentId);
  if (sessionId === null) return { kind: "not_found" };

  const topup = await db.walletTopup.findFirst({
    where: { provider: provider.id, providerSessionId: sessionId },
    select: {
      id: true,
      clubId: true,
      customerId: true,
      amountMinor: true,
      bonusMinor: true,
      currency: true,
      status: true,
      idempotencyKey: true,
    },
  });
  if (topup === null) return { kind: "not_found" };
  if (topup.status === "settled") return { kind: "already_settled", topupId: topup.id };

  const session = await provider.fetchSession(sessionId);
  if (!session.ok) return { kind: "provider_error" };

  const matched = findMatchingPaidTopupPayment(
    session.value.snapshot.payments,
    topup.amountMinor,
    topup.currency,
  );
  if (matched === null) return { kind: "not_paid" };

  const credited = await creditWalletLedger(db, {
    clubId: topup.clubId,
    customerId: topup.customerId,
    entryKind: "topup_settled",
    amountMinor: topup.amountMinor,
    bonusAmountMinor: topup.bonusMinor,
    idempotencyKey: topup.idempotencyKey,
    referenceType: "wallet_topup",
    referenceId: topup.id,
    note: "شحن محفظة عبر بوابة الدفع",
  });
  if (!credited.ok) {
    // دفعة مؤكدة عند المزوّد بلا رصيد: تُسجَّل بوضوح كي لا تضيع بين «مرجع غير معروف».
    logger.error("wallet.topup_ledger_error", { topupId: topup.id, code: credited.error.code });
    return { kind: "ledger_error" };
  }
  await db.walletTopup.updateMany({
    where: { id: topup.id, status: "pending" },
    data: { status: "settled", providerPaymentId: matched.paymentId, settledAt: new Date() },
  });
  return { kind: "settled", topupId: topup.id };
}

const MAX_PENDING_CHECK = 3;

/** يفحص طلبات شحن المحفظة المعلّقة للعميل عند عودته لصفحة `/account` كي ينعكس الرصيد فورًا. */
export async function verifyPendingWalletTopupsForCustomer(customerId: string): Promise<void> {
  const payments = getPayments();
  if (payments === null || payments.deps.provider.id === "fake") return;
  const pending = await payments.deps.db.walletTopup.findMany({
    where: {
      customerId,
      provider: payments.deps.provider.id,
      status: "pending",
      providerSessionId: { not: null },
    },
    orderBy: { createdAt: "desc" },
    take: MAX_PENDING_CHECK,
    select: { providerSessionId: true },
  });
  for (const row of pending) {
    if (row.providerSessionId !== null) {
      await settleWalletTopupFromProvider(payments, row.providerSessionId, null);
    }
  }
}
