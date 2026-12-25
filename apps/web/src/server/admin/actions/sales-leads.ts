"use server";

import { revalidatePath } from "next/cache";
import { ADMIN_ROUTES } from "@/config/admin";
import { EMPTY_FORM_STATE, failed, idField, textField, type AdminFormState } from "../form";
import { requireStaff } from "../guard";
import { resetTrialPass } from "../sales/leads";

const INVALID = "sales.invalid_request";
const CONFIRM_INPUT_LENGTH = 8;

/**
 * «إلغاء التذكرة»: يحذف طلب تجربة واحدًا بعد تأكيد صريح في النموذج (خانة `confirm`)، فيستطيع الجوال طلب
 * تذكرة جديدة. للمالك والمدير (`orders.settle`)؛ غيرهما يرد عليه الحارس 404. الحذف وسطر تدقيقه معاملة واحدة.
 */
export async function resetTrialPassAction(
  _previous: AdminFormState,
  formData: FormData,
): Promise<AdminFormState> {
  const context = await requireStaff("orders.settle");
  const leadId = idField(formData, "leadId");
  if (leadId === null) {
    return failed(INVALID);
  }
  if (textField(formData, "confirm", CONFIRM_INPUT_LENGTH) !== "yes") {
    return failed("lead.reset_unconfirmed");
  }
  const reset = await resetTrialPass(context, leadId, new Date());
  if (!reset.ok) {
    return failed(reset.error.reason);
  }
  revalidatePath(ADMIN_ROUTES.leads);
  return EMPTY_FORM_STATE;
}
