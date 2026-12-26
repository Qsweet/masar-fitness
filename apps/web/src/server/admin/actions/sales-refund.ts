"use server";

import { redirect } from "next/navigation";
import { orderPath } from "@/config/admin";
import { failed, idField, textField, type AdminFormState } from "../form";
import { requireStaff } from "../guard";
import { recordRefund } from "../sales/refund";

const INVALID = "sales.invalid_request";
/** أوسع من حدود المجال، فيصل الطويل إليه ويُرفض بسببه لا كفارغ. */
const TEXT_INPUT_LENGTH = 5_000;

/** تسجيل استرداد كلي تم عند المزوّد لطلب يلا ستارت. لا يحرّك مالًا. */
export async function recordRefundAction(
  _previous: AdminFormState,
  formData: FormData,
): Promise<AdminFormState> {
  const context = await requireStaff("orders.settle");
  const orderId = idField(formData, "orderId");
  if (orderId === null) {
    return failed(INVALID);
  }
  const recorded = await recordRefund(
    context,
    {
      orderId,
      reference: textField(formData, "reference", TEXT_INPUT_LENGTH),
      reason: textField(formData, "reason", TEXT_INPUT_LENGTH),
      confirmed: formData.get("confirmed") === "yes",
    },
    new Date(),
  );
  if (!recorded.ok) {
    return failed(recorded.error.reason);
  }
  redirect(`${orderPath(orderId)}?done=order_refund_recorded`);
}
