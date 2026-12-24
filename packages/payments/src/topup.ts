/**
 * تسوية شحن المحفظة: الطريق الوحيد من حدث خارجي (إشعار، عودة العميل، مطابقة دورية) إلى الرصيد.
 * تقرأ الجلسة من المزوّد بالمفتاح السري ثم تسلّم اللقطة إلى `applyTopupSnapshot`. لا شيء من جسم
 * الإشعار يدخل في القرار: معرّفاته للبحث فقط.
 */
import {
  applyTopupSnapshot,
  claimClosedTopups,
  claimPendingTopups,
  findTopupBySession,
  type TopupOutcome,
  type TopupRef,
} from "@masar/db";
import { DomainError } from "@masar/domain";
import type { SyncDeps } from "./deps";
import type { SyncTrigger } from "./sync";
import {
  RECONCILE_BASE_INTERVAL_MS,
  RECONCILE_BATCH_SIZE,
  RECONCILE_MAX_INTERVAL_MS,
  SETTLED_RECHECK_INTERVAL_MS,
  SETTLED_RECHECK_WINDOW_MS,
} from "./timing";

export type TopupSettlementResult =
  | { readonly kind: "settled"; readonly topupId: string }
  | { readonly kind: "already_settled"; readonly topupId: string }
  /** المزوّد أغلق الجلسة بلا مال: حُسم الشحن منتهيًا أو فاشلًا. */
  | { readonly kind: "closed"; readonly topupId: string }
  | { readonly kind: "not_found" }
  | { readonly kind: "not_paid" }
  | { readonly kind: "provider_error" }
  /** الدفعة مؤكدة لكن قيد الدفتر لم يُكتب: الشحن يبقى كما كان ليُعاد، لا يُعلَّم مسوّى بلا رصيد. */
  | { readonly kind: "ledger_error" };

export interface TopupReconcileSummary {
  /** شحنات معلّقة قُرئت من المزوّد. */
  readonly topupsChecked: number;
  readonly topupsCredited: number;
  readonly topupsClosed: number;
}

function logOutcome(deps: SyncDeps, outcome: TopupOutcome, trigger: SyncTrigger): void {
  const base = { topupId: outcome.topupId, provider: deps.provider.id, trigger };
  if (outcome.status !== outcome.previousStatus) {
    deps.logger.info("payment.topup_sync", {
      ...base,
      statusBefore: outcome.previousStatus,
      statusAfter: outcome.status,
    });
  }
  for (const incident of outcome.openedAlerts) {
    deps.logger.error("payment.incident_open", { ...base, incident });
  }
}

function toResult(outcome: TopupOutcome): TopupSettlementResult {
  const { topupId, status, previousStatus } = outcome;
  if (status === "settled") {
    return { kind: previousStatus === "settled" ? "already_settled" : "settled", topupId };
  }
  return status === previousStatus ? { kind: "not_paid" } : { kind: "closed", topupId };
}

/** عطل الكتابة لا يوقف بقية الدفعة ولا يضيع: يُسجَّل، والشحن يبقى كما كان فتعيده المطابقة. */
async function applySafely(
  deps: SyncDeps,
  topupId: string,
  apply: () => ReturnType<typeof applyTopupSnapshot>,
): Promise<TopupOutcome | null> {
  try {
    const applied = await apply();
    if (applied.ok) {
      return applied.value;
    }
    deps.logger.error("wallet.topup_ledger_error", {
      topupId,
      provider: deps.provider.id,
      errorCode: applied.error.reason,
    });
  } catch (error) {
    // اسم الخطأ وحده: رسالة القاعدة قد تحمل قيمًا
    deps.logger.error("wallet.topup_ledger_error", {
      topupId,
      provider: deps.provider.id,
      errorCode: error instanceof DomainError ? error.reason : "unexpected",
      reason: error instanceof Error ? error.name : "unknown",
    });
  }
  return null;
}

async function syncTopup(
  deps: SyncDeps,
  topup: TopupRef,
  trigger: SyncTrigger,
): Promise<TopupSettlementResult> {
  const { db, provider, logger, clock } = deps;
  const session = await provider.fetchSession(topup.providerSessionId);
  if (!session.ok) {
    logger.warn("payment.provider_error", {
      topupId: topup.id,
      provider: provider.id,
      trigger,
      errorKind: session.error.kind,
      errorCode: session.error.code,
      httpStatus: session.error.httpStatus,
    });
    return { kind: "provider_error" };
  }
  const { snapshot } = session.value;
  const outcome = await applySafely(deps, topup.id, () =>
    applyTopupSnapshot(db, { topupId: topup.id, snapshot, now: clock() }),
  );
  if (outcome === null) {
    return { kind: "ledger_error" };
  }
  logOutcome(deps, outcome, trigger);
  return toResult(outcome);
}

/** يسوّي الشحن الذي تخصه جلسة أو دفعة عند المزوّد. */
export async function settleTopup(
  deps: SyncDeps,
  reference: { readonly sessionId: string | null; readonly paymentId: string | null },
  trigger: SyncTrigger,
): Promise<TopupSettlementResult> {
  const { db, provider } = deps;
  let { sessionId } = reference;
  if (sessionId === null && reference.paymentId !== null) {
    const looked = await provider.fetchPaymentSession(reference.paymentId);
    sessionId = looked.ok ? looked.value : null;
  }
  if (sessionId === null) {
    return { kind: "not_found" };
  }
  const topup = await findTopupBySession(db, provider.id, sessionId);
  return topup === undefined ? { kind: "not_found" } : syncTopup(deps, topup, trigger);
}

/** الشحنات المعلّقة، الأقدم فحصًا أولًا وبحد الدفعة: تغني عن الإشعار الضائع وعن عودة العميل. */
export async function reconcilePendingTopups(
  deps: SyncDeps,
  now: Date,
): Promise<TopupReconcileSummary> {
  const due = await claimPendingTopups(deps.db, {
    provider: deps.provider.id,
    now,
    baseIntervalMs: RECONCILE_BASE_INTERVAL_MS,
    maxIntervalMs: RECONCILE_MAX_INTERVAL_MS,
    limit: RECONCILE_BATCH_SIZE,
  });
  let topupsCredited = 0;
  let topupsClosed = 0;
  for (const topup of due) {
    const { kind } = await syncTopup(deps, topup, "reconcile");
    topupsCredited += kind === "settled" ? 1 : 0;
    topupsClosed += kind === "closed" ? 1 : 0;
  }
  return { topupsChecked: due.length, topupsCredited, topupsClosed };
}

/** ما حُسم خلال نافذة إعادة الفحص: يُكشف العكس، وتُضاف دفعة وصلت بعد الإنهاء وضاع إشعارها. */
export async function recheckClosedTopups(deps: SyncDeps, now: Date): Promise<number> {
  const due = await claimClosedTopups(deps.db, {
    provider: deps.provider.id,
    now,
    closedAfter: new Date(now.getTime() - SETTLED_RECHECK_WINDOW_MS),
    checkedBefore: new Date(now.getTime() - SETTLED_RECHECK_INTERVAL_MS),
    limit: RECONCILE_BATCH_SIZE,
  });
  for (const topup of due) {
    await syncTopup(deps, topup, "reconcile");
  }
  return due.length;
}
