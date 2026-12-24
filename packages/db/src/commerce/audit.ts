/** سطر التدقيق: إلحاق فقط (trigger)، وبلا جوال ولا اسم في `data`. */
import { DomainError } from "@masar/domain";
import type { Prisma } from "../generated/prisma/client";
import type { Tx } from "./transaction";

export type AuditEntityType =
  | "order"
  | "membership"
  | "refund"
  | "assessment_request"
  | "payment_attempt"
  | "customer"
  | "manual_payment"
  | "product"
  | "promotion"
  | "club"
  | "content_release"
  | "content_draft"
  | "content_slide"
  | "media_asset"
  | "tracking_integration"
  | "showcase_offer"
  | "blog_article"
  | "person"
  | "content_generation"
  | "digital_enrollment"
  | "digital_support_case"
  | "digital_offer"
  | "wallet_account";
export type AuditActor = "system" | "customer" | "staff" | "provider";
/** موظف اللوحة بمعرّفه: `staff:<uuid>` (قيد `audit_logs_actor_known`). */
export type StaffAuditActor = `staff:${string}`;

/** قيم بسيطة فقط: لا كائنات متداخلة يختبئ فيها حقل شخصي. */
export type AuditValue = string | number | boolean | null;

export interface AuditEntry {
  readonly clubId: string;
  readonly entityType: AuditEntityType;
  readonly entityId: string;
  readonly action: string;
  readonly fromState: string | null;
  readonly toState: string | null;
  readonly actor: AuditActor | StaffAuditActor;
  readonly data: Readonly<Record<string, AuditValue>>;
  readonly at: Date;
}

/**
 * مفاتيح لا تُكتب في التدقيق أبدًا. الفحص بالمفتاح لا بالقيمة: معرّف دفعة المزوّد قد يحوي أرقامًا
 * تشبه الجوال، والقيم كلها يكتبها الكود لا العميل.
 */
const PERSONAL_KEYS = /phone|mobile|name/i;

/** يُستعمل أيضًا لبيانات حوادث الدفع: القاعدة نفسها على كل ما يُحفظ بلا اسم ولا جوال. */
export function assertNoPersonalData(data: AuditEntry["data"]): void {
  for (const key of Object.keys(data)) {
    if (PERSONAL_KEYS.test(key)) {
      throw new DomainError("invariant", "audit.personal_data");
    }
  }
}

export async function writeAudit(tx: Tx, entry: AuditEntry): Promise<void> {
  assertNoPersonalData(entry.data);
  const data: Prisma.InputJsonObject = { ...entry.data };
  await tx.auditLog.create({
    data: {
      clubId: entry.clubId,
      entityType: entry.entityType,
      entityId: entry.entityId,
      action: entry.action,
      fromState: entry.fromState,
      toState: entry.toState,
      actor: entry.actor,
      data,
      createdAt: entry.at,
    },
  });
}
