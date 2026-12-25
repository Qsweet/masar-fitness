"use server";

import { redirect } from "next/navigation";
import { orderPath } from "@/config/admin";
import { failed, idField, textField, type AdminFormState } from "../form";
import { requireStaff } from "../guard";
import { resolveIncident } from "../sales/incident";

const INVALID = "sales.invalid_request";
const CODE_INPUT_LENGTH = 32;
/** أوسع من حد الملاحظة، فيصل الطويل إلى المجال ويُرفض بسببه لا كفارغ. */
const NOTE_INPUT_LENGTH = 5_000;

/** إغلاق حادثة دفع معكوسة بنتيجة من القائمة وملاحظة. لا يحرّك مالًا. */
export async function resolveIncidentAction(
  _previous: AdminFormState,
  formData: FormData,
): Promise<AdminFormState> {
  const context = await requireStaff("orders.settle");
  const orderId = idField(formData, "orderId");
  const incidentId = idField(formData, "incidentId");
  if (orderId === null || incidentId === null) {
    return failed(INVALID);
  }
  const outcome = textField(formData, "outcome", CODE_INPUT_LENGTH);
  const note = textField(formData, "note", NOTE_INPUT_LENGTH);
  const resolved = await resolveIncident(
    context,
    { orderId, incidentId, outcome, note },
    new Date(),
  );
  if (!resolved.ok) {
    return failed(resolved.error.reason);
  }
  redirect(`${orderPath(orderId)}?done=incident_resolved`);
}
