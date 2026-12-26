import {
  parseWholeNumber,
  parseZonedDateTime,
  SERVICE_OFFER_LIMITS,
  SERVICE_TIME_ZONE,
  SLOT_CAPACITY_MAX,
  SLOT_REPEAT_WEEKS_MAX,
  type FieldIssue,
  type Result,
  err,
  ok,
} from "@masar/domain";
import type { FormValues } from "../field-form";
import { isUuid } from "../form";
import { parseDay } from "./time-fields";

/** نموذج الموعد (القرار 179): لا قيمة افتراضية لعدد الأماكن ولا للمدة. */
const DATE_TIME_LENGTH = 16;
const NUMBER_LENGTH = 32;
const UUID_LENGTH = 36;
const MS_PER_MINUTE = 60_000;

export const SLOT_LIMITS = {
  coachId: UUID_LENGTH,
  startsAt: DATE_TIME_LENGTH,
  minutes: NUMBER_LENGTH,
  capacity: NUMBER_LENGTH,
  weeks: NUMBER_LENGTH,
} as const;

/** أسبوع واحد هو «موعد واحد»، لا قرار عن المالك. */
export const NEW_SLOT_VALUES = { weeks: "1" } as const;

export interface SlotRequest {
  readonly coachId: string;
  readonly startsAt: Date;
  readonly endsAt: Date;
  readonly capacity: number;
  readonly weeks: number;
}

function within(text: string | undefined, min: number, max: number): number | null {
  const value = parseWholeNumber(text ?? "");
  return value !== null && value >= min && value <= max ? value : null;
}

export function readSlotRequest(values: FormValues): Result<SlotRequest, readonly FieldIssue[]> {
  const { sessionMinutesMin, sessionMinutesMax } = SERVICE_OFFER_LIMITS;
  const coachId = isUuid(values.coachId ?? "") ? (values.coachId ?? "") : null;
  const starts = parseZonedDateTime(values.startsAt ?? "", SERVICE_TIME_ZONE);
  const minutes = within(values.minutes, sessionMinutesMin, sessionMinutesMax);
  const capacity = within(values.capacity, 1, SLOT_CAPACITY_MAX);
  const weeks = within(values.weeks, 1, SLOT_REPEAT_WEEKS_MAX);
  if (coachId !== null && starts.ok && minutes !== null && capacity !== null && weeks !== null) {
    const startsAt = starts.value;
    const endsAt = new Date(startsAt.getTime() + minutes * MS_PER_MINUTE);
    return ok({ coachId, startsAt, endsAt, capacity, weeks });
  }
  const checks: readonly (readonly [boolean, string, string])[] = [
    [coachId === null, "coachId", "slot.coach_required"],
    [!starts.ok, "startsAt", "slot.start_invalid"],
    [minutes === null, "minutes", "slot.minutes_invalid"],
    [capacity === null, "capacity", "slot.capacity_invalid"],
    [weeks === null, "weeks", "slot.weeks_invalid"],
  ];
  return err(checks.filter(([bad]) => bad).map(([, field, reason]) => ({ field, reason })));
}

/** نتيجة الإضافة في الرابط: عدد ما أُضيف والأيام التي لم تُضف. */
export interface SlotReport {
  readonly created: number;
  readonly skipped: readonly string[];
}

export function reportQuery({ created, skipped }: SlotReport): string {
  const query = new URLSearchParams({ created: String(created) });
  if (skipped.length > 0) {
    query.set("skipped", skipped.join("."));
  }
  return query.toString();
}

/** يُقرأ من الرابط بحدوده: رابط مصنوع لا يعرض إلا عددًا معقولًا وأيامًا قائمة. */
export function readReport(created: unknown, skipped: unknown): SlotReport | null {
  const count = typeof created === "string" ? within(created, 1, SLOT_REPEAT_WEEKS_MAX) : null;
  if (count === null) {
    return null;
  }
  const days = typeof skipped === "string" ? skipped.split(".") : [];
  return {
    created: count,
    skipped: days
      .slice(0, SLOT_REPEAT_WEEKS_MAX)
      .map(parseDay)
      .filter((day) => day !== null),
  };
}
