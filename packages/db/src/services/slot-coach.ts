/**
 * تبديل مدرب موعد (القرار 174): الحق للنادي لا للمدرب، فالموعد يبقى بوقته وطاقته وحجوزاته ويتغير مدربه وحده.
 * البديل مفعّل ومن الفئة نفسها ومتاح في ذلك الوقت وبلا موعد آخر يتداخل (محفّز الموعد تحت قفل صفه).
 */
import { DomainError, err, isWithinAvailability, ok, type Result } from "@masar/domain";
import type { Db } from "../client";
import { writeAudit, type StaffAuditActor } from "../commerce/audit";
import { inTransaction, type Tx } from "../commerce/transaction";
import { loadCoachAvailability } from "./coach-hours";
import { lockCoach } from "./coaches";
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

async function replaceInTransaction(
  tx: Tx,
  input: ReplaceCoachInput,
): Promise<Result<ReplacedCoach, DomainError>> {
  // ترتيب إنشاء الموعد نفسه: المدرب ثم الموعد
  const coach = await lockCoach(tx, input.coachId, input.clubId);
  if (coach === undefined) {
    return err(new DomainError("not_found", "coach.not_found"));
  }
  // قفل الموعد قبل قراءته: إلغاء متزامن يُرى ملغى هنا (`slot.not_open`) لا عطلًا من المحفّز
  await tx.$queryRaw`
    SELECT id::text AS id FROM service_slots
    WHERE id = ${input.slotId}::uuid AND club_id = ${input.clubId}::uuid FOR UPDATE`;
  const slot = await tx.serviceSlot.findFirst({
    where: { id: input.slotId, clubId: input.clubId },
  });
  if (slot === null) {
    return err(new DomainError("not_found", "slot.not_found"));
  }
  if (slot.coachId === coach.id) {
    return ok({ keptBookings: slot.bookedCount, replayed: true });
  }
  if (slot.status !== "open") {
    return err(new DomainError("conflict", "slot.not_open"));
  }
  if (slot.startsAt.getTime() <= input.now.getTime()) {
    return err(new DomainError("conflict", "slot.already_started"));
  }
  if (!coach.active) {
    return err(new DomainError("conflict", "slot.coach_inactive"));
  }
  if (coach.category !== slot.category) {
    return err(new DomainError("conflict", "slot.coach_category_mismatch"));
  }
  if (!isWithinAvailability(slot, await loadCoachAvailability(tx, coach.id))) {
    return err(new DomainError("conflict", "slot.outside_availability"));
  }
  await tx.serviceSlot.update({
    where: { id: slot.id },
    data: { coachId: coach.id, updatedAt: input.now },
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
