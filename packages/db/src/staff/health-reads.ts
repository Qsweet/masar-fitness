/**
 * سجل قراءة البيانات الصحية (EA-042، القرار 158): سطر واحد لكل فتح صفحة، فيه من قرأ ومتى وطلبات من
 * قُرئت بياناتهم. معرّفات فقط: لا سؤال ولا نتيجة مسح ولا بريد.
 */
import type { Db } from "../client";
import { writeAudit, type AuditEntityType, type StaffAuditActor } from "../commerce/audit";

/** نوع الصفحة ← حدثها. الكيان نوع السجل المقروء، ومعرّفه النادي لأن الصفحة قائمة لا سجل واحد. */
const ACTIONS = {
  digital_support_case: "health_cases_viewed",
  digital_enrollment: "health_scans_viewed",
} as const satisfies Partial<Record<AuditEntityType, string>>;

export const HEALTH_READ_ACTIONS = Object.values(ACTIONS);
/** يفصل المعرّفات في `orderIds`: بيانات السطر قيم بسيطة لا قوائم. */
export const HEALTH_READ_SEPARATOR = ",";

export interface HealthRead {
  readonly clubId: string;
  readonly subject: keyof typeof ACTIONS;
  readonly orderIds: readonly string[];
  readonly actor: StaffAuditActor;
  readonly now: Date;
}

export async function recordHealthRead(db: Db, read: HealthRead): Promise<void> {
  const orderIds = [...new Set(read.orderIds)];
  await writeAudit(db, {
    clubId: read.clubId,
    entityType: read.subject,
    entityId: read.clubId,
    action: ACTIONS[read.subject],
    fromState: null,
    toState: null,
    actor: read.actor,
    data: { count: orderIds.length, orderIds: orderIds.join(HEALTH_READ_SEPARATOR) },
    at: read.now,
  });
}
