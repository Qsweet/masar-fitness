/**
 * ما يراه الموظف من خطة تقسيط وما يغيّره (القرار 220، الدفعة 4): أين وصلت اليوم، وهل يُقبل موعد جديد. الموعد
 * الجديد دورة جديدة: رابط يُرسل يومه وسماح كامل بعده.
 */
import { DomainError } from "../../errors";
import { err, ok, type Result } from "../../result";
import { addDays, comparePlainDates, daysBetween, type PlainDate } from "../lifecycle/plain-date";
import { graceEndsOn, isPastGrace, lostOn, type PlanDay } from "./lifecycle";

/** أبعد موعد جديد من اليوم. */
export const MAX_POSTPONE_DAYS = 60;

/**
 * `upcoming` لم يحن القسط. `unsent` حان ورابطه لم يُرسل، فالمهلة لم تبدأ. `grace` في السماح. `late` تجاوزه
 * ويُجمَّد في الدورة التالية. `suspended` مجمَّد.
 */
export type PlanStage = "upcoming" | "unsent" | "grace" | "late" | "suspended";

export interface PlanOutlook {
  readonly stage: PlanStage;
  /** اليوم الذي يتغير بعده الحال: آخر السماح، أو يوم الفقدان. null: لا مهلة تجري. */
  readonly until: PlainDate | null;
}

/** حال خطة قائمة اليوم. قسط واحد على الأقل لم يُسدد. */
export function planOutlook(day: PlanDay): PlanOutlook {
  if (day.status === "suspended") {
    return { stage: "suspended", until: lostOn(day) };
  }
  const next = day.unpaid[0];
  if (next === undefined || comparePlainDates(next.dueOn, day.today) > 0) {
    return { stage: "upcoming", until: null };
  }
  const until = graceEndsOn(next, day.graceDays);
  if (until === null) {
    return { stage: "unsent", until };
  }
  return { stage: isPastGrace(next, day.graceDays, day.today) ? "late" : "grace", until };
}

export interface RescheduleRequest {
  readonly sequence: number;
  readonly dueOn: PlainDate;
  /** ينقل ما بعده بعدد الأيام نفسه. */
  readonly shiftRest: boolean;
}

export interface NewDueDate {
  readonly sequence: number;
  readonly dueOn: PlainDate;
}

function invalid(reason: string): Result<never, DomainError> {
  return err(new DomainError("validation", reason, { field: "dueOn" }));
}

/** المواعيد الجديدة: أقدم قسط غير مسدد وحده، من اليوم إلى حد التأجيل، ولا يسبقه قسط بعده. */
export function rescheduleInstallments(
  day: PlanDay,
  { sequence, dueOn, shiftRest }: RescheduleRequest,
): Result<readonly NewDueDate[], DomainError> {
  const [next, following] = day.unpaid;
  if (next?.sequence !== sequence) {
    return err(new DomainError("conflict", "installments.not_next"));
  }
  if (
    comparePlainDates(dueOn, day.today) < 0 ||
    comparePlainDates(dueOn, addDays(day.today, MAX_POSTPONE_DAYS)) > 0
  ) {
    return invalid("installments.due_on_invalid");
  }
  const days = daysBetween(next.dueOn, dueOn);
  if (days === 0) {
    return invalid("installments.due_on_same");
  }
  if (!shiftRest && following !== undefined && comparePlainDates(dueOn, following.dueOn) >= 0) {
    return invalid("installments.due_on_after_next");
  }
  const moved = shiftRest ? day.unpaid : [next];
  return ok(moved.map((item) => ({ sequence: item.sequence, dueOn: addDays(item.dueOn, days) })));
}
