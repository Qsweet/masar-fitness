import "server-only";
import { settleTopup } from "@masar/payments";
import { getPayments } from "./runtime";

const MAX_PENDING_CHECK = 3;

/**
 * يفحص أحدث شحنات العميل المعلّقة عند فتحه `/account` كي ينعكس رصيده فورًا بعد عودته من البوابة.
 * تسريع فقط: ما لا يبلغه هذا الفحص تحسمه المطابقة الدورية (`reconcilePendingTopups`).
 */
export async function verifyPendingWalletTopupsForCustomer(customerId: string): Promise<void> {
  const payments = getPayments();
  if (payments === null || payments.deps.provider.id === "fake") return;
  const { deps } = payments;
  const pending = await deps.db.walletTopup.findMany({
    where: {
      customerId,
      provider: deps.provider.id,
      status: "pending",
      providerSessionId: { not: null },
    },
    orderBy: { createdAt: "desc" },
    take: MAX_PENDING_CHECK,
    select: { providerSessionId: true },
  });
  for (const { providerSessionId } of pending) {
    await settleTopup(deps, { sessionId: providerSessionId, paymentId: null }, "return");
  }
}
