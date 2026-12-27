import "server-only";
import {
  listHoldingSlots,
  loadClubHours,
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
import { serviceSlotPath } from "@/config/admin-services";
import { getAdminDictionary } from "@/i18n/admin";
import { fill } from "@/i18n/fill";
import { formatNumber } from "@/i18n/format";
import { failureOf, type FormFailure, type FormValues } from "../field-form";
import type { StaffContext } from "../session";
import { AUTO_SLOTS_ON, COACH_ACTIVE, type COACH_LIMITS } from "./coach-form";
import { slotTime } from "./schedule-view";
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

/** أسباب تمنعها مواعيد بعينها، فيعرض الرفض روابطها. */
const HELD_REASONS: ReadonlySet<string> = new Set([
  "coach.category_in_use",
  "coach.has_open_slots",
]);
/** يكفي ليبدأ بها؛ والعدد كله في نص الرفض. */
const LINKS_SHOWN = 10;

async function withHoldingSlots(
  { staff }: StaffContext,
  coachId: string | undefined,
  failure: FormFailure,
): Promise<FormFailure> {
  if (coachId === undefined || failure.error === null || !HELD_REASONS.has(failure.error)) {
    return failure;
  }
  const slots = await listHoldingSlots(getDb(), {
    clubId: staff.clubId,
    coachId,
    now: new Date(),
  });
  const text = getAdminDictionary().services.coaches.holding;
  return {
    ...failure,
    detail: formatNumber(slots.length),
    links: slots.slice(0, LINKS_SHOWN).map((slot) => ({
      href: serviceSlotPath(slot.id),
      label: fill(slot.bookedCount > 0 ? text.booked : text.manual, { time: slotTime(slot) }),
    })),
  };
}

/** ما آلت إليه المواعيد بعد الحفظ: طابقت، أو تعثرت فيعيدها العامل، أو لا تُقرأ ساعات النادي فلا تتغير. */
export type SlotsRefresh = "synced" | "delayed" | "hours_unreadable";

/**
 * المواعيد التلقائية بعد الحفظ (القرار 189)، بساعات النادي التي يقرؤها العامل المجدول نفسها. تعثّرها لا يُسقط ما
 * حُفظ. وساعات منشورة لا تُقرأ: لا مطابقة على ساعات مجهولة، ويُقال للموظف.
 */
async function refreshSlots({ staff }: StaffContext, coachId: string): Promise<SlotsRefresh> {
  try {
    const facilityHours = await loadClubHours(getDb());
    if (facilityHours === null) {
      logger.error("services.auto_schedule_hours_unreadable", { coachId });
      return "hours_unreadable";
    }
    const synced = await syncCoachSlots(getDb(), {
      clubId: staff.clubId,
      coachId,
      facilityHours,
      actor: staffActor(staff.id),
      now: new Date(),
    });
    if (!synced.ok) {
      throw synced.error;
    }
    return "synced";
  } catch (error) {
    logger.error("services.auto_schedule_failed", { coachId, error });
    return "delayed";
  }
}

export interface SavedCoach {
  readonly coachId: string;
  readonly slots: SlotsRefresh;
}

export async function saveCoach(
  context: StaffContext,
  values: FormValues,
  existing: { readonly coachId: string; readonly expectedUpdatedAt: Date } | null,
): Promise<Result<SavedCoach, FormFailure>> {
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
    const failure = shownFailure(failureOf(saved.error));
    return err(await withHoldingSlots(context, existing?.coachId, failure));
  }
  const { coachId } = saved.value;
  return ok({ coachId, slots: await refreshSlots(context, coachId) });
}

interface CoachTarget {
  readonly coachId: string;
  readonly expectedUpdatedAt: Date;
}

export async function saveCoachHours(
  context: StaffContext,
  target: CoachTarget,
  values: FormValues,
): Promise<Result<SavedCoach, FormFailure>> {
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
  const { coachId } = target;
  return ok({ coachId, slots: await refreshSlots(context, coachId) });
}

export async function saveCoachAutoSlots(
  context: StaffContext,
  target: CoachTarget,
  values: FormValues,
): Promise<Result<SavedCoach, FormFailure>> {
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
  const { coachId } = target;
  return ok({ coachId, slots: await refreshSlots(context, coachId) });
}
