import "server-only";
import {
  saveServiceCoach,
  setCoachAutoSlots,
  setCoachWeeklyHours,
  staffActor,
  syncCoachSlots,
} from "@masar/db";
import {
  err,
  isServiceCategory,
  ok,
  parseWholeNumber,
  validateCoachProfile,
  type FieldIssue,
  type Result,
} from "@masar/domain";
import { getDb } from "../../db";
import { logger } from "../../logger";
import { publishedFacilityHours } from "../../services/sale-gate";
import { failureOf, type FormFailure, type FormValues } from "../field-form";
import type { StaffContext } from "../session";
import { AUTO_SLOTS_ON, COACH_ACTIVE, type COACH_LIMITS } from "./coach-form";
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

/**
 * المواعيد التلقائية بعد الحفظ (القرار 189). تعثّرها لا يُسقط ما حُفظ: العامل المجدول يعيدها خلال دقائق.
 */
async function refreshSlots({ staff }: StaffContext, coachId: string): Promise<void> {
  try {
    const synced = await syncCoachSlots(getDb(), {
      clubId: staff.clubId,
      coachId,
      facilityHours: await publishedFacilityHours(),
      actor: staffActor(staff.id),
      now: new Date(),
    });
    if (!synced.ok) {
      throw synced.error;
    }
  } catch (error) {
    logger.error("services.auto_schedule_failed", { coachId, error });
  }
}

export async function saveCoach(
  context: StaffContext,
  values: FormValues,
  existing: { readonly coachId: string; readonly expectedUpdatedAt: Date } | null,
): Promise<Result<string, FormFailure>> {
  const draft = readCoach(values);
  if (!draft.ok) {
    return draft;
  }
  const { staff } = context;
  const saved = await saveServiceCoach(getDb(), {
    ...draft.value,
    ...existing,
    clubId: staff.clubId,
    actor: staffActor(staff.id),
    now: new Date(),
  });
  if (!saved.ok) {
    return err(shownFailure(failureOf(saved.error)));
  }
  await refreshSlots(context, saved.value.coachId);
  return ok(saved.value.coachId);
}

interface CoachTarget {
  readonly coachId: string;
  readonly expectedUpdatedAt: Date;
}

export async function saveCoachHours(
  context: StaffContext,
  target: CoachTarget,
  values: FormValues,
): Promise<Result<true, FormFailure>> {
  const { windows, invalid } = parseWeeklyHours(values);
  if (invalid.length > 0) {
    return err(failureOf(invalid.flatMap((field) => issue(field, "coach_hours.window_invalid"))));
  }
  const saved = await setCoachWeeklyHours(getDb(), {
    ...target,
    clubId: context.staff.clubId,
    windows,
    actor: staffActor(context.staff.id),
    now: new Date(),
  });
  if (!saved.ok) {
    return err(failureOf(saved.error));
  }
  await refreshSlots(context, target.coachId);
  return ok(true);
}

export async function saveCoachAutoSlots(
  context: StaffContext,
  target: CoachTarget,
  values: FormValues,
): Promise<Result<true, FormFailure>> {
  // غير الرقم يصير صفرًا فيرفضه المجال بسببه
  const saved = await setCoachAutoSlots(getDb(), {
    ...target,
    clubId: context.staff.clubId,
    setting: {
      enabled: values.enabled === AUTO_SLOTS_ON,
      minutes: parseWholeNumber(values.minutes ?? "") ?? 0,
      capacity: parseWholeNumber(values.capacity ?? "") ?? 0,
    },
    actor: staffActor(context.staff.id),
    now: new Date(),
  });
  if (!saved.ok) {
    return err(failureOf(saved.error));
  }
  await refreshSlots(context, target.coachId);
  return ok(true);
}
