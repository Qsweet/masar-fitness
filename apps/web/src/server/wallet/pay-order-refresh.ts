import "server-only";
import type { Db } from "@masar/db";
import type { DomainError, Result } from "@masar/domain";
import { requestIp } from "../checkout/throttle";
import { refreshBeforeStart } from "../payments/bnpl-engine";
import { allowPaymentCheck } from "../payments/throttle";
import {
  payOrderFromWallet,
  WALLET_PROVIDER,
  type WalletOrderPayInput,
  type WalletPaidOrder,
} from "./pay-order";

/**
 * السداد من المحفظة، ومع محاولة بوابة حيّة تُقرأ من مزوّدها مرة ثم يُعاد السداد مرة: جلسة تركها العميل
 * وانتهت عند المزوّد لا تحجبه، وما بقي حيًّا يحجبه كما كان. الرفض بهذا السبب يأتي بعد فحص ملكية الطلب
 * تحت القفل، فلا يقرأ أحد محاولة طلب غيره. حد القراءات نفسه لصفحة العودة.
 */
export async function payOrderFromWalletRefreshing(
  db: Db,
  input: WalletOrderPayInput,
): Promise<Result<WalletPaidOrder, DomainError>> {
  const first = await payOrderFromWallet(db, input);
  if (first.ok || first.error.reason !== "payment.attempt_in_progress") {
    return first;
  }
  if (!allowPaymentCheck(await requestIp())) {
    return first;
  }
  const order = await db.order.findUnique({
    where: { publicToken: input.publicToken },
    select: { id: true },
  });
  if (order === null) {
    return first;
  }
  await refreshBeforeStart(order.id, WALLET_PROVIDER);
  return payOrderFromWallet(db, { ...input, now: new Date() });
}
