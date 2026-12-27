/** إعداد «المواعيد تلقائيًا من ساعات العمل» لمدرب (القرار 189). المواعيد نفسها يكتبها `syncCoachSlots` بعده. */
import {
  checkAutoSlots,
  ok,
  type AutoSlotSetting,
  type DomainError,
  type Result,
} from "@masar/domain";
import type { Db } from "../client";
import { writeAudit, type StaffAuditActor } from "../commerce/audit";
import { inTransaction, type Tx } from "../commerce/transaction";
import { lockEditableCoach } from "./coaches";

export interface CoachAutoSlotsInput {
  readonly clubId: string;
  readonly coachId: string;
  readonly setting: AutoSlotSetting;
  /** `updated_at` كما رُسم في النموذج: تعديل متزامن يُرفض. */
  readonly expectedUpdatedAt?: Date;
  readonly actor: StaffAuditActor;
  readonly now: Date;
}

export async function setCoachAutoSlots(
  db: Db | Tx,
  input: CoachAutoSlotsInput,
): Promise<Result<true, DomainError>> {
  const checked = checkAutoSlots(input.setting);
  if (!checked.ok) {
    return checked;
  }
  const { enabled, minutes, capacity } = checked.value;
  return inTransaction<true>(db, async (tx) => {
    const editable = await lockEditableCoach(tx, input);
    if (!editable.ok) {
      return editable;
    }
    await tx.serviceCoach.update({
      where: { id: input.coachId },
      data: {
        autoSlots: enabled,
        autoSlotMinutes: minutes,
        autoSlotCapacity: capacity,
        updatedAt: input.now,
      },
    });
    await writeAudit(tx, {
      clubId: input.clubId,
      entityType: "club",
      entityId: input.clubId,
      action: "service_coach_auto_set",
      fromState: null,
      toState: null,
      actor: input.actor,
      data: { coachId: input.coachId, autoSlots: enabled, sessionMinutes: minutes, capacity },
      at: input.now,
    });
    return ok(true);
  });
}
