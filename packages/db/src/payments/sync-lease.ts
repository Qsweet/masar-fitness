/** مطالبة المزامنة: مزامنة واحدة لكل محاولة في كل لحظة، فلا يتكرر استدعاء المزوّد بلا حاجة. */
import { isLiveAttempt, ok, type IncidentKind } from "@masar/domain";
import type { Db } from "../client";
import { inTransaction } from "../commerce/transaction";
import type { PaymentAttempt } from "../generated/prisma/client";
import { openIncident } from "./incidents";
import { toAttemptRecord, type PaymentAttemptRecord } from "./records";

export interface ClaimSyncInput {
  readonly attemptId: string;
  readonly now: Date;
  /** عمر المطالبة: أطول من أسوأ زمن لقراءة المزوّد، فإن توقفت العملية تحررت المحاولة بعده. */
  readonly leaseMs: number;
}

/**
 * يطالب بمزامنة المحاولة. يرجع صفها إن نال المطالبة، أو undefined إن كانت مزامنة أخرى جارية
 * (أو لا محاولة بهذا المعرّف)، فيُكتفى بها. `applyProviderSnapshot` تحرر المطالبة عند الكتابة.
 */
export async function claimAttemptSync(
  db: Db,
  input: ClaimSyncInput,
): Promise<PaymentAttemptRecord | undefined> {
  const leaseUntil = new Date(input.now.getTime() + input.leaseMs);
  const claimed = await db.$queryRaw<{ id: string }[]>`
    UPDATE payment_attempts SET sync_lease_until = ${leaseUntil}
    WHERE id = ${input.attemptId}::uuid
      AND (sync_lease_until IS NULL OR sync_lease_until < ${input.now})
    RETURNING id::text AS id`;
  if (claimed.length === 0) {
    return undefined;
  }
  const row: PaymentAttempt = await db.paymentAttempt.findUniqueOrThrow({
    where: { id: input.attemptId },
  });
  return toAttemptRecord(row);
}

/** متى يصير تعذّر القراءة تنبيهًا للموظفين. */
export interface UnreadableAlert {
  /** بعد كم من `deadline_at` تُفتح حادثة `stuck_pending` لمحاولة حيّة لا تُقرأ. */
  readonly stuckAlertAfterMs: number;
  /** رمز ثابت من كودنا للعطل، لا نص من المزوّد. */
  readonly errorCode: string;
}

/**
 * تعذّرت قراءة المزوّد: تُحرَّر المطالبة ويُعدّ الفحص، فيتراجع تكرار المطابقة ولا تتغير الحالة.
 * محاولة حيّة ما زالت لا تُقرأ بعد موعدها بالعتبة (مفتاح مبدَّل مثلًا) تحجب طلبها ولا تُحسم وحدها:
 * تُفتح لها حادثة `stuck_pending` كي يراها الموظفون. ترجع ما فُتح الآن.
 */
export async function recordSyncFailure(
  db: Db,
  attemptId: string,
  now: Date,
  alert?: UnreadableAlert,
): Promise<IncidentKind[]> {
  const recorded = await inTransaction<IncidentKind[]>(db, async (tx) => {
    const attempt = toAttemptRecord(
      await tx.paymentAttempt.update({
        where: { id: attemptId },
        data: {
          syncLeaseUntil: null,
          lastCheckedAt: now,
          checkCount: { increment: 1 },
          updatedAt: now,
        },
      }),
    );
    const live = isLiveAttempt(attempt.status, attempt.settledAt !== null);
    if (alert === undefined || !live) {
      return ok([]);
    }
    if (now.getTime() < attempt.deadlineAt.getTime() + alert.stuckAlertAfterMs) {
      return ok([]);
    }
    const data = {
      reason: "provider_unreadable",
      errorCode: alert.errorCode,
      deadlineAt: attempt.deadlineAt.toISOString(),
    };
    const target = { clubId: attempt.clubId, orderId: attempt.orderId, attemptId };
    const opened = await openIncident(tx, target, { kind: "stuck_pending", data }, now);
    return ok(opened ? ["stuck_pending"] : []);
  });
  return recorded.ok ? recorded.value : [];
}

/** تُحرَّر المطالبة بلا فحص (محاولة لا جلسة لها أو ليست لهذا المزوّد). */
export async function releaseAttemptSync(db: Db, attemptId: string): Promise<void> {
  await db.$executeRaw`
    UPDATE payment_attempts SET sync_lease_until = NULL WHERE id = ${attemptId}::uuid`;
}
