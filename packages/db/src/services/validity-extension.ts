/**
 * تمديد الصلاحية حين يتعذّر على النادي تقديم حصة (القرار 178): الجلسة تعود في محفّز الحجز، وهنا يُضمن لصاحبها
 * وقت لحجز بديلها. التمديد إلى الأمام فقط، للحق المفعّل وحده، وبسطر تدقيق على طلبه.
 */
import { clubCancelValidityFloor } from "@masar/domain";
import { writeAudit, type StaffAuditActor } from "../commerce/audit";
import type { Tx } from "../commerce/transaction";

export interface ClubCancellation {
  readonly clubId: string;
  /** حقوق الحجوزات التي ألغاها النادي؛ صفوفها مقفولة عند المنادي. */
  readonly entitlementIds: readonly string[];
  readonly slotId: string;
  readonly slotStartsAt: Date;
  readonly actor: StaffAuditActor;
  readonly now: Date;
}

/** يمدّ ما تقصر صلاحيته عن أسبوع بعد الحصة الملغاة. يرجع معرّفات الحقوق التي مُدّت. */
export async function extendForClubCancellation(
  tx: Tx,
  input: ClubCancellation,
): Promise<string[]> {
  if (input.entitlementIds.length === 0) {
    return [];
  }
  const floor = clubCancelValidityFloor(input.slotStartsAt);
  const extended = await tx.$queryRaw<{ id: string; order_id: string; previous: Date }[]>`
    UPDATE service_entitlements e SET valid_until = ${floor}, updated_at = ${input.now}
    FROM service_entitlements old
    WHERE old.id = e.id AND e.id = ANY(${[...input.entitlementIds]}::uuid[])
      AND e.status = 'active' AND e.valid_until < ${floor}
    RETURNING e.id::text AS id, e.order_id::text AS order_id, old.valid_until AS previous`;
  for (const row of extended) {
    await writeAudit(tx, {
      clubId: input.clubId,
      entityType: "order",
      entityId: row.order_id,
      action: "service_entitlement_validity_extended",
      fromState: null,
      toState: null,
      actor: input.actor,
      data: {
        slotId: input.slotId,
        from: row.previous.toISOString(),
        to: floor.toISOString(),
      },
      at: input.now,
    });
  }
  return extended.map((row) => row.id);
}
