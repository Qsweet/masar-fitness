"use server";

import {
  bookServiceSlot,
  cancelServiceBooking,
  closeServiceEntitlement,
  markServiceAttendance,
  staffActor,
} from "@masar/db";
import { isStaffCloseReason } from "@masar/domain";
import { redirect } from "next/navigation";
import { after } from "next/server";
import {
  SERVICE_ROUTES,
  serviceClosePath,
  serviceDayPath,
  serviceSlotPath,
} from "@/config/admin-services";
import { getDb } from "../../db";
import { runCancellationDispatch } from "../../services/cancellation-mail";
import { requireServices } from "../../services/flag";
import { publishedFacilityHours } from "../../services/sale-gate";
import { withNotice } from "../blog/notice-path";
import { failed, idField, textField, type AdminFormState } from "../form";
import { requireStaff } from "../guard";
import { parseDay } from "../services/time-fields";

/** الحجوزات والحضور وإغلاق باقة عميل (القرار 179). */
const INVALID = "services.invalid_request";
const CODE_LENGTH = 40;

/** يعود الموظف إلى حيث كان: صفحة الموعد أو يوم الحجوزات. */
function back(formData: FormData, notice: string): never {
  const slotId = idField(formData, "slotId");
  if (slotId !== null) {
    redirect(withNotice(serviceSlotPath(slotId), notice));
  }
  const day = parseDay(formData.get("day"));
  redirect(withNotice(day === null ? SERVICE_ROUTES.bookings : serviceDayPath(day), notice));
}

export async function bookForCustomerAction(
  _previous: AdminFormState,
  formData: FormData,
): Promise<AdminFormState> {
  const { staff } = await requireStaff("services.book");
  requireServices();
  const slotId = idField(formData, "slotId");
  const entitlementId = idField(formData, "entitlementId");
  if (slotId === null || entitlementId === null) {
    return failed(slotId === null ? INVALID : "booking.customer_required");
  }
  const booked = await bookServiceSlot(getDb(), {
    clubId: staff.clubId,
    entitlementId,
    slotId,
    by: { kind: "staff", actor: staffActor(staff.id) },
    facilityHours: await publishedFacilityHours(),
    now: new Date(),
  });
  if (!booked.ok) {
    return failed(booked.error.reason);
  }
  return back(formData, "service_booked");
}

export async function markAttendanceAction(
  _previous: AdminFormState,
  formData: FormData,
): Promise<AdminFormState> {
  const { staff } = await requireStaff("services.book");
  requireServices();
  const bookingId = idField(formData, "bookingId");
  const mark = textField(formData, "mark", CODE_LENGTH);
  if (bookingId === null || (mark !== "attended" && mark !== "no_show")) {
    return failed(INVALID);
  }
  const marked = await markServiceAttendance(getDb(), {
    clubId: staff.clubId,
    bookingId,
    mark,
    actor: staffActor(staff.id),
    now: new Date(),
  });
  if (!marked.ok) {
    return failed(marked.error.reason);
  }
  return back(formData, "service_attendance_saved");
}

/** إلغاء من النادي: تعود الجلسة، وتُمدّ الصلاحية حين تلزم، وتُرسل رسالة بعد الرد (القرار 182). */
export async function cancelBookingAction(
  _previous: AdminFormState,
  formData: FormData,
): Promise<AdminFormState> {
  const { staff } = await requireStaff("services.manage");
  requireServices();
  const bookingId = idField(formData, "bookingId");
  if (bookingId === null) {
    return failed(INVALID);
  }
  const cancelled = await cancelServiceBooking(getDb(), {
    clubId: staff.clubId,
    bookingId,
    reason: "club",
    actor: staffActor(staff.id),
    now: new Date(),
  });
  if (!cancelled.ok) {
    return failed(cancelled.error.reason);
  }
  after(runCancellationDispatch);
  return back(formData, "service_booking_cancelled");
}

export async function closeEntitlementAction(
  _previous: AdminFormState,
  formData: FormData,
): Promise<AdminFormState> {
  const { staff } = await requireStaff("services.manage");
  requireServices();
  const orderId = idField(formData, "orderId");
  const reason = textField(formData, "reason", CODE_LENGTH);
  if (orderId === null || !isStaffCloseReason(reason)) {
    return failed(orderId === null ? INVALID : "service_entitlement.reason_required");
  }
  const closed = await closeServiceEntitlement(getDb(), {
    clubId: staff.clubId,
    orderId,
    reason,
    actor: staffActor(staff.id),
    now: new Date(),
  });
  if (!closed.ok) {
    return failed(closed.error.reason);
  }
  redirect(withNotice(serviceClosePath(orderId), "service_closed"));
}
