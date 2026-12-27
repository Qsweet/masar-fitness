/**
 * تبديل مدرب موعد (القرار 178): الحق للنادي لا للمدرب، فالموعد يبقى بوقته وطاقته وحجوزاته ويتغير مدربه وحده.
 * البديل مفعّل ومن الفئة نفسها ومتاح في ذلك الوقت وبلا موعد آخر يتداخل (محفّز الموعد تحت قفل صفه).
 */
import { DomainError, err, isWithinAvailability, ok, type Result } from "@masar/domain";
import type { Db } from "../client";
import type { ServiceSlot } from "../generated/prisma/client";
import { writeAudit, type StaffAuditActor } from "../commerce/audit";
import { inTransaction, type Tx } from "../commerce/transaction";
import { clearUpcomingAuto, skipAutoSlot } from "./auto-slot-rows";
import { loadCoachAvailability } from "./coach-hours";
import { lockCoach, type LockedCoach } from "./coaches";
import { mapServiceDbError } from "./sql-errors";

export interface ReplaceCoachInput {
  readonly clubId: string;
  readonly slotId: string;
  /** المدرب البديل. */
  readonly coachId: string;
  readonly actor: StaffAuditActor;
  readonly now: Date;
}

export interface ReplacedCoach {
  /** الحجوزات القائمة التي بقيت على الموعد. */
  readonly keptBookings: number;
  readonly replayed: boolean;
}

interface Sides {
  readonly coach: LockedCoach;
  readonly slot: ServiceSlot;
}

/**
 * الأقفال: المدربان معًا بترتيب المعرّف (الحالي يُكتب له وقت لا يُعاد، والبديل يُفحص تداخله) ثم الموعد. الموعد يُقرأ
 * بعد قفله: إلغاء متزامن يُرى ملغى هنا (`slot.not_open`) لا عطلًا من المحفّز.
 */
async function lockSides(tx: Tx, input: ReplaceCoachInput): Promise<Result<Sides, DomainError>> {
  const where = { id: input.slotId, clubId: input.clubId };
  const before = await tx.serviceSlot.findFirst({ where, select: { coachId: true } });
  const locked = new Map<string, LockedCoach>();
  for (const id of [...new Set([input.coachId, before?.coachId ?? input.coachId])].sort()) {
    const row = await lockCoach(tx, id, input.clubId);
    if (row !== undefined) {
      locked.set(id, row);
    }
  }
  const coach = locked.get(input.coachId);
  if (coach === undefined) {
    return err(new DomainError("not_found", "coach.not_found"));
  }
  await tx.$queryRaw`
    SELECT id::text AS id FROM service_slots
    WHERE id = ${input.slotId}::uuid AND club_id = ${input.clubId}::uuid FOR UPDATE`;
  const slot = await tx.serviceSlot.findFirst({ where });
  if (slot === null) {
    return err(new DomainError("not_found", "slot.not_found"));
  }
  return slot.coachId === before?.coachId
    ? ok({ coach, slot })
    : err(new DomainError("conflict", "slot.coach_changed"));
}

/** سبب رفض التبديل، أو null. */
async function refusal(tx: Tx, { coach, slot }: Sides, now: Date): Promise<string | null> {
  if (slot.status !== "open") {
    return "slot.not_open";
  }
  if (slot.startsAt.getTime() <= now.getTime()) {
    return "slot.already_started";
  }
  if (!coach.active) {
    return "slot.coach_inactive";
  }
  if (coach.category !== slot.category) {
    return "slot.coach_category_mismatch";
  }
  return isWithinAvailability(slot, await loadCoachAvailability(tx, coach.id))
    ? null
    : "slot.outside_availability";
}

async function replaceInTransaction(
  tx: Tx,
  input: ReplaceCoachInput,
): Promise<Result<ReplacedCoach, DomainError>> {
  const sides = await lockSides(tx, input);
  if (!sides.ok) {
    return sides;
  }
  const { coach, slot } = sides.value;
  if (slot.coachId === coach.id) {
    return ok({ keptBookings: slot.bookedCount, replayed: true });
  }
  const reason = await refusal(tx, sides.value, input.now);
  if (reason !== null) {
    return err(new DomainError("conflict", reason));
  }
  // القرار 189: موعد البديل التلقائي الخالي في الوقت نفسه يُخلي مكانه، والموعد المنقول يصير يدويًا، ووقته لا يُعاد
  // للمدرب الذي نُقل عنه
  await clearUpcomingAuto(tx, coach.id, input.now, slot);
  await skipAutoSlot(tx, slot.coachId, slot);
  await tx.serviceSlot.update({
    where: { id: slot.id },
    data: { coachId: coach.id, auto: false, updatedAt: input.now },
  });
  await writeAudit(tx, {
    clubId: input.clubId,
    entityType: "club",
    entityId: input.clubId,
    action: "service_slot_coach_replaced",
    fromState: null,
    toState: null,
    actor: input.actor,
    data: { slotId: slot.id, fromCoachId: slot.coachId, toCoachId: coach.id },
    at: input.now,
  });
  return ok({ keptBookings: slot.bookedCount, replayed: false });
}

/** يبدّل مدرب موعد قادم مفتوح دون أن يمسّ حجزًا واحدًا عليه. */
export async function replaceSlotCoach(
  db: Db,
  input: ReplaceCoachInput,
): Promise<Result<ReplacedCoach, DomainError>> {
  try {
    return await inTransaction(db, (tx) => replaceInTransaction(tx, input));
  } catch (error) {
    const mapped = mapServiceDbError(error);
    if (mapped !== undefined) {
      return err(mapped);
    }
    throw error;
  }
}
