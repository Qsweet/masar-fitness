"use server";

import { redirect } from "next/navigation";
import { serviceCoachPath } from "@/config/admin-services";
import { requireServices } from "../../services/flag";
import { withNotice } from "../blog/notice-path";
import { formFailure, readFormValues, rejectedForm, type FieldFormState } from "../field-form";
import { idField, isUuid, textField } from "../form";
import { requireStaff } from "../guard";
import { AUTO_SLOTS_LIMITS, COACH_LIMITS } from "../services/coach-form";
import {
  saveCoach,
  saveCoachAutoSlots,
  saveCoachHours,
  type SavedCoach,
} from "../services/coaches";
import { HOURS_LIMITS } from "../services/time-fields";

/** ملف المدرب وساعاته (القرار 179). */
const INVALID = "services.invalid_request";
const TOKEN_LENGTH = 40;

/** المدرب القائم بوقت تعديله كما رُسم، أو null لمدرب جديد، أو undefined لطلب مصنوع. */
function readTarget(formData: FormData) {
  if (formData.get("coachId") === null) {
    return null;
  }
  const coachId = idField(formData, "coachId");
  const expectedUpdatedAt = new Date(textField(formData, "updatedAt", TOKEN_LENGTH));
  return coachId === null || Number.isNaN(expectedUpdatedAt.getTime())
    ? undefined
    : { coachId, expectedUpdatedAt };
}

/** صفحة المدرب بخبر الحفظ؛ وإن لم تُحدَّث المواعيد فالخبر يقول ذلك بدل أن يعد بها. */
function savedPath({ coachId, slots }: SavedCoach, notice: string): string {
  const shown = slots === "synced" ? notice : `service_slots_${slots}`;
  return withNotice(serviceCoachPath(coachId), shown);
}

export async function saveServiceCoachAction(
  _previous: FieldFormState,
  formData: FormData,
): Promise<FieldFormState> {
  const context = await requireStaff("services.manage");
  requireServices();
  const values = readFormValues(formData, COACH_LIMITS);
  const target = readTarget(formData);
  if (target === undefined || (values.photo !== "" && !isUuid(values.photo ?? ""))) {
    return rejectedForm(values, formFailure(INVALID));
  }
  const saved = await saveCoach(context, values, target);
  if (!saved.ok) {
    return rejectedForm(values, saved.error);
  }
  const notice = target === null ? "service_coach_created" : "service_coach_saved";
  redirect(savedPath(saved.value, notice));
}

export async function saveCoachHoursAction(
  _previous: FieldFormState,
  formData: FormData,
): Promise<FieldFormState> {
  const context = await requireStaff("services.manage");
  requireServices();
  const values = readFormValues(formData, HOURS_LIMITS);
  const target = readTarget(formData);
  if (target === undefined || target === null) {
    return rejectedForm(values, formFailure(INVALID));
  }
  const saved = await saveCoachHours(context, target, values);
  if (!saved.ok) {
    return rejectedForm(values, saved.error);
  }
  redirect(savedPath(saved.value, "service_hours_saved"));
}

/** المواعيد تلقائيًا من ساعات العمل (القرار 189). */
export async function saveCoachAutoSlotsAction(
  _previous: FieldFormState,
  formData: FormData,
): Promise<FieldFormState> {
  const context = await requireStaff("services.manage");
  requireServices();
  const values = readFormValues(formData, AUTO_SLOTS_LIMITS);
  const target = readTarget(formData);
  if (target === undefined || target === null) {
    return rejectedForm(values, formFailure(INVALID));
  }
  const saved = await saveCoachAutoSlots(context, target, values);
  if (!saved.ok) {
    return rejectedForm(values, saved.error);
  }
  redirect(savedPath(saved.value, "service_auto_slots_saved"));
}
