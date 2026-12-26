"use server";

import { cancelServiceSlot, createRepeatedSlots, replaceSlotCoach, staffActor } from "@masar/db";
import { isSlotCancelReason, parseWholeNumber } from "@masar/domain";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { serviceSlotPath, serviceWeekPath } from "@/config/admin-services";
import { getDb } from "../../db";
import { runCancellationDispatch } from "../../services/cancellation-mail";
import { requireServices } from "../../services/flag";
import { publishedFacilityHours } from "../../services/sale-gate";
import { withNotice } from "../blog/notice-path";
import { failureOf, readFormValues, rejectedForm, type FieldFormState } from "../field-form";
import { failed, idField, textField, type AdminFormState } from "../form";
import { requireStaff } from "../guard";
import { readSlotRequest, reportQuery, SLOT_LIMITS } from "../services/slot-form";
import { clubDay } from "../services/time-fields";

/** المواعيد (القرار 179): إضافة موعد أو تكراره، وتبديل المدرب، والإلغاء بسبب وعدد المتأثرين. */
const INVALID = "services.invalid_request";
const REASON_LENGTH = 40;
const NUMBER_LENGTH = 8;

export async function createServiceSlotsAction(
  _previous: FieldFormState,
  formData: FormData,
): Promise<FieldFormState> {
  const { staff } = await requireStaff("services.manage");
  requireServices();
  const values = readFormValues(formData, SLOT_LIMITS);
  const request = readSlotRequest(values);
  if (!request.ok) {
    return rejectedForm(values, failureOf(request.error));
  }
  const created = await createRepeatedSlots(getDb(), {
    ...request.value,
    clubId: staff.clubId,
    facilityHours: await publishedFacilityHours(),
    actor: staffActor(staff.id),
    now: new Date(),
  });
  if (!created.ok) {
    return rejectedForm(values, failureOf(created.error));
  }
  const skipped = created.value.skipped.map(clubDay);
  const report = reportQuery({ created: created.value.created, skipped });
  redirect(`${serviceWeekPath(clubDay(request.value.startsAt))}&${report}`);
}

export async function replaceSlotCoachAction(
  _previous: AdminFormState,
  formData: FormData,
): Promise<AdminFormState> {
  const { staff } = await requireStaff("services.manage");
  requireServices();
  const slotId = idField(formData, "slotId");
  const coachId = idField(formData, "coachId");
  if (slotId === null || coachId === null) {
    return failed(slotId === null ? INVALID : "slot.coach_required");
  }
  const replaced = await replaceSlotCoach(getDb(), {
    clubId: staff.clubId,
    slotId,
    coachId,
    actor: staffActor(staff.id),
    now: new Date(),
  });
  if (!replaced.ok) {
    return failed(replaced.error.reason);
  }
  redirect(withNotice(serviceSlotPath(slotId), "service_coach_replaced"));
}

export async function cancelServiceSlotAction(
  _previous: AdminFormState,
  formData: FormData,
): Promise<AdminFormState> {
  const { staff } = await requireStaff("services.manage");
  requireServices();
  const slotId = idField(formData, "slotId");
  const expectedBookings = parseWholeNumber(textField(formData, "affected", NUMBER_LENGTH));
  const reason = textField(formData, "reason", REASON_LENGTH);
  if (slotId === null || expectedBookings === null) {
    return failed(INVALID);
  }
  if (!isSlotCancelReason(reason)) {
    return failed("slot.reason_required");
  }
  const cancelled = await cancelServiceSlot(getDb(), {
    clubId: staff.clubId,
    slotId,
    reason,
    expectedBookings,
    actor: staffActor(staff.id),
    now: new Date(),
  });
  if (!cancelled.ok) {
    return failed(cancelled.error.reason);
  }
  after(runCancellationDispatch);
  redirect(withNotice(serviceSlotPath(slotId), "service_slot_cancelled"));
}
