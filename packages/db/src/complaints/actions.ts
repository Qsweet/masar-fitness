import type { AuditValue, StaffAuditActor } from "../commerce/audit";
import { writeAudit } from "../commerce/audit";
import type { Tx } from "../commerce/transaction";

/**
 * أحداث الشكاوى في سجل التدقيق (القرار 185). كيانها النادي ومعرّف الشكوى في `data`: قيد `audit_logs` على
 * الكيانات قائم، وتوسيعه تعديل لجدول حي. لا نص شكوى ولا ملاحظة ولا اسم ولا جوال ولا بريد هنا أبدًا.
 */
export const COMPLAINT_AUDIT_ACTIONS = [
  "complaint_submitted",
  "complaints_viewed",
  "complaint_viewed",
  "complaint_moved",
  "complaint_assigned",
  "complaint_prioritized",
  "complaint_responded",
  "complaint_noted",
] as const;
export type ComplaintAuditAction = (typeof COMPLAINT_AUDIT_ACTIONS)[number];

export interface ComplaintAudit {
  readonly clubId: string;
  readonly actor: "customer" | StaffAuditActor;
  readonly action: ComplaintAuditAction;
  readonly data: Readonly<Record<string, AuditValue>>;
  readonly from?: string;
  readonly to?: string;
  readonly at: Date;
}

export async function auditComplaint(tx: Tx, entry: ComplaintAudit): Promise<void> {
  await writeAudit(tx, {
    clubId: entry.clubId,
    entityType: "club",
    entityId: entry.clubId,
    action: entry.action,
    fromState: entry.from ?? null,
    toState: entry.to ?? null,
    actor: entry.actor,
    data: entry.data,
    at: entry.at,
  });
}
