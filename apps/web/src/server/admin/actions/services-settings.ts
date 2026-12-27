"use server";

import { confirmRehabLicence, setServiceLessonWindow, staffActor } from "@masar/db";
import { isServiceCategory } from "@masar/domain";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { SERVICE_ROUTES } from "@/config/admin-services";
import { getDb } from "../../db";
import { runAutoSchedule } from "../../services/auto-schedule";
import { requireServices } from "../../services/flag";
import { withNotice } from "../blog/notice-path";
import { failed, textField, type AdminFormState } from "../form";
import { requireStaff } from "../guard";
import { parseWindow, TIME_LENGTH } from "../services/time-fields";

/** ساعات كل خدمة (المالك والمدير)، وترخيص التأهيل الرياضي (المالك وحده) (القرار 179). */
const INVALID = "services.invalid_request";
const CODE_LENGTH = 40;
const YES = "yes";

export async function saveLessonWindowAction(
  _previous: AdminFormState,
  formData: FormData,
): Promise<AdminFormState> {
  const { staff } = await requireStaff("services.manage");
  requireServices();
  const category = textField(formData, "category", CODE_LENGTH);
  const window = parseWindow(
    textField(formData, "from", TIME_LENGTH),
    textField(formData, "to", TIME_LENGTH),
  );
  if (!isServiceCategory(category)) {
    return failed(INVALID);
  }
  if (window === null) {
    return failed("service_settings.lesson_window_invalid");
  }
  const saved = await setServiceLessonWindow(getDb(), {
    clubId: staff.clubId,
    category,
    window,
    actor: staffActor(staff.id),
    now: new Date(),
  });
  if (!saved.ok) {
    return failed(saved.error.reason);
  }
  // المواعيد التلقائية تتبع ساعات الخدمة؛ والعامل المجدول يكمل ما تعثّر هنا
  after(runAutoSchedule);
  redirect(withNotice(SERVICE_ROUTES.settings, "service_window_saved"));
}

/** إقرار المالك أو سحبه. التأكيد يحتاج الخانة مؤشرة، ولا يُفترض. */
export async function confirmRehabLicenceAction(
  _previous: AdminFormState,
  formData: FormData,
): Promise<AdminFormState> {
  const { staff } = await requireStaff("services.licence");
  requireServices();
  const withdraw = formData.get("withdraw") === YES;
  if (!withdraw && formData.get("statement") !== YES) {
    return failed("service_settings.confirm_required");
  }
  const saved = await confirmRehabLicence(getDb(), {
    clubId: staff.clubId,
    staffId: staff.id,
    confirmed: !withdraw,
    now: new Date(),
  });
  if (!saved.ok) {
    return failed(saved.error.reason);
  }
  const notice = withdraw ? "service_licence_withdrawn" : "service_licence_confirmed";
  redirect(withNotice(SERVICE_ROUTES.settings, notice));
}
