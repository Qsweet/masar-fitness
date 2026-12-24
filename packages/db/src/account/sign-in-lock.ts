/**
 * قفل دخول العميل كما تراه اللوحة، وفكّه المدقَّق (EA-008). الجوال لا يخرج من هنا إلى اللوحة: خادم الويب
 * يعطي دالة تحوّله إلى مفاتيح عدّادات (المفتاح السري عنده).
 */
import type { Db } from "../client";
import { writeAudit, type StaffAuditActor } from "../commerce/audit";
import { ensureTransaction } from "../commerce/transaction";
import {
  clearRateLimits,
  isRateLimitScopeExhausted,
  type RateLimitKey,
} from "../rate-limit/counters";

export interface CustomerSignInUnlock {
  readonly clubId: string;
  readonly customerId: string;
  readonly actor: StaffAuditActor;
  readonly at: Date;
}

export interface CustomerSignInCounters {
  readonly keys: readonly RateLimitKey[];
  /** نطاقات أزواج الجوال مع العناوين: تُمحى كاملة. */
  readonly scopes: readonly string[];
}

/**
 * يمحو عدّادات الجوال ويكتب سطر التدقيق (بلا جوال) في معاملة واحدة. false إن لم يكن العميل في هذا النادي.
 */
export async function clearCustomerSignInLock(
  db: Db,
  unlock: CustomerSignInUnlock,
  countersOf: (phoneE164: string) => CustomerSignInCounters,
): Promise<boolean> {
  return ensureTransaction(db, async (tx) => {
    const customer = await tx.customer.findFirst({
      where: { id: unlock.customerId, clubId: unlock.clubId },
      select: { phoneE164: true },
    });
    if (customer === null) {
      return false;
    }
    const { keys, scopes } = countersOf(customer.phoneE164);
    const cleared = await clearRateLimits(tx, keys, scopes);
    await writeAudit(tx, {
      clubId: unlock.clubId,
      entityType: "customer",
      entityId: unlock.customerId,
      action: "customer_sign_in_unlocked",
      fromState: null,
      toState: null,
      actor: unlock.actor,
      data: { cleared },
      at: unlock.at,
    });
    return true;
  });
}

/** عدّاد يمنع الدخول متى بلغ حدّه: لصاحب واحد، أو لأي عنوان في النطاق حين تغيب البصمة. */
export interface CustomerSignInProbe {
  readonly scope: string;
  readonly subjectHash?: string;
  readonly limit: number;
}

/** هل بلغ العميل حدًّا يمنع دخوله الآن، كله أو من أحد العناوين؟ قراءة بلا عدّ. */
export async function isCustomerSignInLocked(
  db: Db,
  customer: { readonly clubId: string; readonly customerId: string },
  probesOf: (phoneE164: string) => readonly CustomerSignInProbe[],
  now: Date,
): Promise<boolean> {
  const row = await db.customer.findFirst({
    where: { id: customer.customerId, clubId: customer.clubId },
    select: { phoneE164: true },
  });
  if (row === null) {
    return false;
  }
  const exhausted = await Promise.all(
    probesOf(row.phoneE164).map((probe) => isRateLimitScopeExhausted(db, probe, now)),
  );
  return exhausted.includes(true);
}
