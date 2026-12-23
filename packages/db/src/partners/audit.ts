import type { Tx } from "../commerce/transaction";
import type { Prisma } from "../generated/prisma/client";

/** محاولة دخول بمعرّف لا يطابق شريكًا: السجل يحتاج كيانًا، ولا يُحفظ ما كُتب. */
export const UNKNOWN_PARTNER_ID = "00000000-0000-0000-0000-000000000000";

export interface PartnerAuditEntry {
  readonly clubId: string;
  /** موظف (`staff:…`)، أو `system` لأحداث بوابة الشريك نفسها (الشريك هو الكيان). */
  readonly actor: "system" | `staff:${string}`;
  readonly entityType: "partner" | "partner_offer";
  readonly entityId: string;
  readonly action: string;
  readonly fromState?: string;
  readonly toState?: string;
  /** لا رمز PIN ولا بصمته ولا رمز جلسة هنا. */
  readonly data?: Prisma.InputJsonObject;
  readonly at?: Date;
}

export async function writePartnerAudit(tx: Tx, entry: PartnerAuditEntry): Promise<void> {
  await tx.auditLog.create({
    data: {
      clubId: entry.clubId,
      entityType: entry.entityType,
      entityId: entry.entityId,
      action: entry.action,
      fromState: entry.fromState ?? null,
      toState: entry.toState ?? null,
      actor: entry.actor,
      data: entry.data ?? {},
      createdAt: entry.at ?? new Date(),
    },
  });
}
