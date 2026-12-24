import "server-only";
import { findAttemptBySession } from "@masar/db";
import { syncAttempt, type SyncResult } from "@masar/payments";
import { getDb } from "../db";
import { logger } from "../logger";
import { syncDepsFor } from "./bnpl-engine";
import {
  sendBnplReceiptSafely,
  type BnplConclusion,
  type BnplEventRef,
  type BnplProvider,
} from "./bnpl-settlement";

const SETTLED: readonly (string | null)[] = ["paid", "replayed"];

type Synced = Extract<SyncResult, { kind: "synced" }>["outcome"];

function concludeSynced(outcome: Synced): BnplConclusion {
  if (SETTLED.includes(outcome.settlement)) return "settled";
  const rejected = outcome.settlement !== null || outcome.action === "incident";
  return rejected || outcome.openedIncidents.length > 0 ? "incident" : "ignored";
}

/**
 * إشعار لدفعة لها محاولة عندنا: منبّه يقول «اقرأ هذه المحاولة»، والقرار والتسوية في `syncAttempt` كما
 * في Moyasar. undefined: لا محاولة بهذا المرجع (جلسة فُتحت قبل دخول التقسيط المحرك).
 * مزامنة أخرى جارية أو مزوّد لم يُقرأ ⇒ `retry` كي يعيد المزوّد الإشعار، ومطالبة المزامنة في القاعدة
 * تحدّ أثر الإغراق: قراءة واحدة لكل محاولة في اللحظة، عبر كل نسخ الخادم.
 */
export async function syncBnplNotification(
  provider: BnplProvider,
  reference: string,
): Promise<BnplConclusion | undefined> {
  const attempt = await findAttemptBySession(getDb(), provider, reference);
  if (attempt === undefined) return undefined;
  const ref: BnplEventRef = { provider, providerPaymentId: reference, orderReference: null };
  const deps = syncDepsFor(provider);
  const result: SyncResult =
    deps === null
      ? { kind: "skipped", reason: "other_provider" }
      : await syncAttempt(deps, attempt.id, "webhook");
  if (result.kind !== "synced") {
    const reason = result.kind === "skipped" ? `skipped:${result.reason}` : result.kind;
    logger.warn("payment.bnpl_webhook_deferred", { ...ref, attemptId: attempt.id, reason });
    return "retry";
  }
  if (result.outcome.status === "captured") {
    // يرسل مرة واحدة ولطلب مدفوع فقط، فالإعادة تستدرك إيصالًا تعطل
    await sendBnplReceiptSafely(ref, result.outcome.orderId);
  }
  return concludeSynced(result.outcome);
}
