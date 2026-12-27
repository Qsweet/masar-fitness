/** إضافة موعد مكرر كل أسبوع (القرار 179): معاملة واحدة، وكل أسبوع بفحوص الموعد الواحد نفسها. */
import {
  DomainError,
  SLOT_REPEAT_WEEKS_MAX,
  err,
  isSkippableRepeat,
  ok,
  weeklySlots,
  type Result,
  type SlotTimes,
} from "@masar/domain";
import type { Db } from "../client";
import { abort, inTransaction, type Tx } from "../commerce/transaction";
import { lockCoach } from "./coaches";
import { createSlotInTransaction, type CreateSlotInput } from "./slots";
import { mapServiceDbError } from "./sql-errors";

export interface RepeatSlotInput extends CreateSlotInput {
  /** 1 = موعد واحد. */
  readonly weeks: number;
}

export interface RepeatedSlots {
  readonly created: number;
  /** بدايات أسابيع لم تُضف: إغلاق أو إجازة أو موعد آخر للمدرب. */
  readonly skipped: readonly Date[];
}

/** المحفّز يرفض التداخل أيضًا، لكن رفضه يُسقط المعاملة كلها: يُفحص قبله تحت قفل المدرب نفسه. */
async function hasOverlap(tx: Tx, coachId: string, slot: SlotTimes): Promise<boolean> {
  const clash = await tx.serviceSlot.findFirst({
    where: {
      coachId,
      status: "open",
      startsAt: { lt: slot.endsAt },
      endsAt: { gt: slot.startsAt },
      // التلقائي الخالي يُخلي مكانه للموعد اليدوي (القرار 189)
      NOT: { auto: true, bookedCount: 0 },
    },
    select: { id: true },
  });
  return clash !== null;
}

async function createWeek(
  tx: Tx,
  input: RepeatSlotInput,
  slot: SlotTimes,
): Promise<Result<unknown, DomainError>> {
  if (await hasOverlap(tx, input.coachId, slot)) {
    return err(new DomainError("conflict", "slot.coach_overlap"));
  }
  return createSlotInTransaction(tx, { ...input, ...slot });
}

async function createAll(
  tx: Tx,
  input: RepeatSlotInput,
): Promise<Result<RepeatedSlots, DomainError>> {
  if ((await lockCoach(tx, input.coachId, input.clubId)) === undefined) {
    return err(new DomainError("not_found", "coach.not_found"));
  }
  const slots = weeklySlots(input, input.weeks);
  const skipped: Date[] = [];
  for (const [week, slot] of slots.entries()) {
    const created = await createWeek(tx, input, slot);
    if (created.ok) {
      continue;
    }
    // الأسبوع الأول هو ما كتبه الموظف بنفسه: رفضه يرجع إليه بسببه
    if (week === 0 || !isSkippableRepeat(created.error.reason)) {
      abort(created.error);
    }
    skipped.push(slot.startsAt);
  }
  return ok({ created: slots.length - skipped.length, skipped });
}

export async function createRepeatedSlots(
  db: Db,
  input: RepeatSlotInput,
): Promise<Result<RepeatedSlots, DomainError>> {
  const { weeks } = input;
  if (!Number.isInteger(weeks) || weeks < 1 || weeks > SLOT_REPEAT_WEEKS_MAX) {
    return err(new DomainError("validation", "slot.weeks_invalid", { field: "weeks" }));
  }
  try {
    return await inTransaction(db, (tx) => createAll(tx, input));
  } catch (error) {
    const mapped = mapServiceDbError(error);
    if (mapped !== undefined) {
      return err(mapped);
    }
    throw error;
  }
}
