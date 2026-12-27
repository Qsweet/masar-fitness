/** توفر المدرب (القراران 173 و178): ساعاته الأسبوعية، واستثناءات أيام بعينها، وقراءتهما لقرار الموعد. */
import {
  DomainError,
  checkCoachException,
  checkWeeklyHours,
  err,
  ok,
  type CoachAvailability,
  type CoachException,
  type Result,
  type WeeklyWindow,
} from "@masar/domain";
import type { Db } from "../client";
import { writeAudit, type StaffAuditActor } from "../commerce/audit";
import { inTransaction, type Tx } from "../commerce/transaction";
import { lockCoach, lockEditableCoach } from "./coaches";

const DATE_LENGTH = 10;

export interface CoachHoursInput {
  readonly clubId: string;
  readonly coachId: string;
  /** الساعات الأسبوعية كاملة: تحل محل ما قبلها. */
  readonly windows: readonly WeeklyWindow[];
  /** `updated_at` كما رُسم في النموذج: تعديل متزامن يُرفض. */
  readonly expectedUpdatedAt?: Date;
  readonly actor: StaffAuditActor;
  readonly now: Date;
}

/** يستبدل الساعات الأسبوعية كلها تحت قفل المدرب، ويحدّث وقت تعديله فلا يكتب مدير فوق مدير. المواعيد القائمة لا تتغير. */
export async function setCoachWeeklyHours(
  db: Db | Tx,
  input: CoachHoursInput,
): Promise<Result<{ windows: number }, DomainError>> {
  const checked = checkWeeklyHours(input.windows);
  if (!checked.ok) {
    return checked;
  }
  return inTransaction(db, async (tx) => {
    const editable = await lockEditableCoach(tx, input);
    if (!editable.ok) {
      return editable;
    }
    await tx.serviceCoachHours.deleteMany({ where: { coachId: input.coachId } });
    await tx.serviceCoachHours.createMany({
      data: checked.value.map((window) => ({ ...window, coachId: input.coachId })),
    });
    await tx.serviceCoach.update({
      where: { id: input.coachId },
      data: { updatedAt: input.now },
    });
    await writeAudit(tx, {
      clubId: input.clubId,
      entityType: "club",
      entityId: input.clubId,
      action: "service_coach_hours_set",
      fromState: null,
      toState: null,
      actor: input.actor,
      data: { coachId: input.coachId, windows: checked.value.length },
      at: input.now,
    });
    return ok({ windows: checked.value.length });
  });
}

export interface CoachExceptionInput {
  readonly clubId: string;
  readonly coachId: string;
  readonly exception: CoachException;
  readonly actor: StaffAuditActor;
  readonly now: Date;
}

/** يضيف استثناء يوم. المكرر بالنافذة نفسها لا يُكتب مرتين (فهرس فريد). */
export async function addCoachException(
  db: Db,
  input: CoachExceptionInput,
): Promise<Result<{ added: boolean }, DomainError>> {
  const checked = checkCoachException(input.exception);
  if (!checked.ok) {
    return checked;
  }
  const { date, kind, window } = checked.value;
  return inTransaction(db, async (tx) => {
    if ((await lockCoach(tx, input.coachId, input.clubId)) === undefined) {
      return err(new DomainError("not_found", "coach.not_found"));
    }
    const added = await tx.$executeRaw`
      INSERT INTO service_coach_exceptions (id, coach_id, on_date, kind, start_minute, end_minute)
      VALUES (gen_random_uuid(), ${input.coachId}::uuid, ${date}::date, ${kind},
        ${window?.startMinute ?? null}::smallint, ${window?.endMinute ?? null}::smallint)
      ON CONFLICT DO NOTHING`;
    if (added === 1) {
      await writeAudit(tx, {
        clubId: input.clubId,
        entityType: "club",
        entityId: input.clubId,
        action: "service_coach_exception_added",
        fromState: null,
        toState: kind,
        actor: input.actor,
        data: { coachId: input.coachId, date },
        at: input.now,
      });
    }
    return ok({ added: added === 1 });
  });
}

/** توفر المدرب كما يقرؤه قرار إنشاء الموعد. */
export async function loadCoachAvailability(
  tx: Db | Tx,
  coachId: string,
): Promise<CoachAvailability> {
  const [hours, exceptions] = [
    await tx.serviceCoachHours.findMany({ where: { coachId } }),
    await tx.serviceCoachException.findMany({ where: { coachId } }),
  ];
  return {
    hours,
    exceptions: exceptions.map((row): CoachException => {
      const date = row.onDate.toISOString().slice(0, DATE_LENGTH);
      const window =
        row.startMinute === null || row.endMinute === null
          ? null
          : { startMinute: row.startMinute, endMinute: row.endMinute };
      if (row.kind === "unavailable") {
        return { date, kind: "unavailable", window };
      }
      if (window === null) {
        throw new DomainError("invariant", "coach_exception.window_missing");
      }
      return { date, kind: "available", window };
    }),
  };
}
