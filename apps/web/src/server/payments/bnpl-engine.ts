import "server-only";
import { findLatestAttemptForOrder } from "@masar/db";
import { isLiveAttempt } from "@masar/domain";
import {
  createTabbyProvider,
  createTamaraProvider,
  parseBnplConfig,
  syncAttempt,
  type BnplBuyerDetails,
  type BnplConfig,
  type PaymentProvider,
  type SyncDeps,
} from "@masar/payments";
import { getDb } from "../db";
import { logger } from "../logger";
import { dispatchOrderReceiptIfNeeded } from "../messaging/order-receipt";
import type { BnplProvider } from "./bnpl-settlement";
import { getPayments, paymentLogger } from "./runtime";

/** إعدادات التقسيط، مع سطر خطأ لكل خلل ضبط (اسم المتغير فقط، بلا قيمته). */
export function readBnplConfig(): BnplConfig {
  const cfg = parseBnplConfig(process.env);
  for (const problem of cfg.problems) {
    logger.error("payment.bnpl_config_invalid", { variable: problem.variable });
  }
  return cfg;
}

export function isBnplProvider(id: string): id is BnplProvider {
  return id === "tabby" || id === "tamara";
}

/** محوّل التقسيط كما هو مضبوط، أو null إن لم تُضبط مفاتيحه. `buyer` لبدء جلسة وحده. */
export function bnplProvider(
  cfg: BnplConfig,
  id: BnplProvider,
  buyer?: BnplBuyerDetails,
): PaymentProvider | null {
  const options = buyer === undefined ? { fetch } : { fetch, buyer };
  if (id === "tabby") {
    return cfg.tabby === null ? null : createTabbyProvider(cfg.tabby, options);
  }
  return cfg.tamara === null ? null : createTamaraProvider(cfg.tamara, options);
}

export function bnplDeps(provider: PaymentProvider): SyncDeps {
  return { db: getDb(), provider, logger: paymentLogger, clock: () => new Date() };
}

/** تبعيات مزامنة محاولة بمزوّدها هي، أيًّا كان المزوّد المضبوط للبطاقات. null إن لم يعد مضبوطًا. */
export function syncDepsFor(providerId: string): SyncDeps | null {
  if (!isBnplProvider(providerId)) {
    return getPayments()?.deps ?? null;
  }
  const provider = bnplProvider(readBnplConfig(), providerId);
  return provider === null ? null : bnplDeps(provider);
}

/**
 * قبل بدء الدفع: محاولة تقسيط حيّة، أو محاولة عند مزوّد آخر، تُقرأ من مزوّدها أولًا. من ألغى عند تابي
 * ثم اختار البطاقة لا يبقى محجوبًا، ومن دفع فعلًا لا تُفتح له جلسة ثانية. القاعدة نفسها باقية: ما
 * بقي حيًّا بعد القراءة يمنع محاولة جديدة (`payment.attempt_in_progress`). العطل يُسجَّل ولا يُرمى.
 */
export async function refreshBeforeStart(orderId: string, nextProvider: string): Promise<void> {
  try {
    const attempt = await findLatestAttemptForOrder(getDb(), orderId);
    if (attempt === undefined || !isLiveAttempt(attempt.status, attempt.settledAt !== null)) {
      return;
    }
    if (attempt.provider === nextProvider && !isBnplProvider(nextProvider)) {
      return;
    }
    const deps = syncDepsFor(attempt.provider);
    if (deps !== null) {
      await syncAttempt(deps, attempt.id, "return");
      // القراءة قد تجد الدفعة مكتملة فتسوّيها: الإيصال مرة واحدة ولطلب مدفوع فقط
      await dispatchOrderReceiptIfNeeded(orderId);
    }
  } catch (error) {
    logger.error("payment.refresh_before_start_failed", { orderId, error });
  }
}
