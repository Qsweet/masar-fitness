import "server-only";
import { saveServiceCoach, setCoachWeeklyHours, staffActor } from "@masar/db";
import {
  err,
  isServiceCategory,
  ok,
  validateCoachProfile,
  type FieldIssue,
  type Result,
} from "@masar/domain";
import { getDb } from "../../db";
import { failureOf, type FormFailure, type FormValues } from "../field-form";
import type { StaffContext } from "../session";
import { COACH_ACTIVE, type COACH_LIMITS } from "./coach-form";
import { parseWeeklyHours } from "./time-fields";

/** كتابات المدربين باسم الموظف وداخل ناديه (القرار 179). */
const NAME_FIELD = "name";

/** سبب الاسم من القاعدة يغطي اللغتين: يظهر تحت الاسم العربي. */
function shownFailure(failure: FormFailure): FormFailure {
  const { [NAME_FIELD]: name, ...fields } = failure.fields;
  return name === undefined ? failure : { ...failure, fields: { ...fields, nameAr: name } };
}

function issue(field: string, reason: string): FieldIssue[] {
  return [{ field, reason }];
}

function readCoach(values: FormValues) {
  const read = (name: keyof typeof COACH_LIMITS): string => values[name] ?? "";
  const category = read("category");
  const profile = validateCoachProfile({
    photoAssetId: read("photo") === "" ? null : read("photo"),
    bioAr: read("bioAr"),
    bioEn: read("bioEn"),
    certificates: read("certificates"),
  });
  if (!isServiceCategory(category)) {
    return err(failureOf(issue("category", "coach.category_invalid")));
  }
  if (!profile.ok) {
    return err(failureOf(profile.error));
  }
  return ok({
    name: { ar: read("nameAr"), en: read("nameEn") },
    category: category,
    active: read("active") === COACH_ACTIVE,
    profile: profile.value,
  });
}

export async function saveCoach(
  { staff }: StaffContext,
  values: FormValues,
  existing: { readonly coachId: string; readonly expectedUpdatedAt: Date } | null,
): Promise<Result<string, FormFailure>> {
  const draft = readCoach(values);
  if (!draft.ok) {
    return draft;
  }
  const saved = await saveServiceCoach(getDb(), {
    ...draft.value,
    ...existing,
    clubId: staff.clubId,
    actor: staffActor(staff.id),
    now: new Date(),
  });
  return saved.ok ? ok(saved.value.coachId) : err(shownFailure(failureOf(saved.error)));
}

export async function saveCoachHours(
  { staff }: StaffContext,
  target: { readonly coachId: string; readonly expectedUpdatedAt: Date },
  values: FormValues,
): Promise<Result<true, FormFailure>> {
  const { windows, invalid } = parseWeeklyHours(values);
  if (invalid.length > 0) {
    return err(failureOf(invalid.flatMap((field) => issue(field, "coach_hours.window_invalid"))));
  }
  const saved = await setCoachWeeklyHours(getDb(), {
    ...target,
    clubId: staff.clubId,
    windows,
    actor: staffActor(staff.id),
    now: new Date(),
  });
  return saved.ok ? ok(true) : err(failureOf(saved.error));
}
