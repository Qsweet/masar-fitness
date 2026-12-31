"use server";

import type { DomainError, Result } from "@masar/domain";
import { redirect } from "next/navigation";
import { ADMIN_ROUTES, installmentPlanPath } from "@/config/admin";
import { failed, idField, textField, type AdminFormState } from "../form";
import { requireStaff } from "../guard";
import {
  endPlan,
  moveInstallment,
  payInstallmentByHand,
  settleMessage,
} from "../sales/installment-desk";
import { switchInstallments } from "../sales/installments";
import type { StaffContext } from "../session";

const CODE_LENGTH = 32;
const DATE_LENGTH = 10;
/** أطول من حد المرجع (64): الزائد يصل إلى المجال فيُرفض برسالته. */
const REFERENCE_LENGTH = 200;
const INVALID = "sales.invalid_request";

type Work = (orderId: string, now: Date) => Promise<Result<unknown, DomainError>>;

/** بعد حارس الفعل (صلاحية الدفع اليدوي نفسها): العمل، ثم العودة إلى الخطة بتنبيه. */
async function planAction(
  context: StaffContext,
  form: FormData,
  notice: string,
  work: Work,
): Promise<AdminFormState> {
  const orderId = idField(form, "orderId");
  if (orderId === null) return failed(INVALID);
  const done = await work(orderId, new Date());
  if (!done.ok) return failed(done.error.reason);
  redirect(`${installmentPlanPath(orderId)}?done=${notice}`);
}

const text = (form: FormData, name: string, length = CODE_LENGTH) => textField(form, name, length);
const sequenceOf = (form: FormData) => Number(text(form, "sequence"));

export async function payInstallmentAction(
  _previous: AdminFormState,
  form: FormData,
): Promise<AdminFormState> {
  const context = await requireStaff("orders.settle");
  const values = {
    sequence: sequenceOf(form),
    method: text(form, "method"),
    externalReference: text(form, "externalReference", REFERENCE_LENGTH),
    receivedOn: text(form, "receivedOn", DATE_LENGTH),
    confirmed: form.get("confirmed") === "yes",
  };
  return planAction(context, form, "installment_paid", (orderId, now) =>
    payInstallmentByHand(context, orderId, values, now),
  );
}

export async function rescheduleInstallmentAction(
  _previous: AdminFormState,
  form: FormData,
): Promise<AdminFormState> {
  const context = await requireStaff("orders.settle");
  const values = {
    sequence: sequenceOf(form),
    dueOn: text(form, "dueOn", DATE_LENGTH),
    scope: text(form, "scope"),
  };
  return planAction(context, form, "installment_rescheduled", (orderId, now) =>
    moveInstallment(context, orderId, values, now),
  );
}

export async function endInstallmentPlanAction(
  _previous: AdminFormState,
  form: FormData,
): Promise<AdminFormState> {
  const context = await requireStaff("orders.settle");
  const values = { reason: text(form, "reason"), confirmed: form.get("confirmed") === "yes" };
  return planAction(context, form, "installment_plan_ended", (orderId, now) =>
    endPlan(context, orderId, values, now),
  );
}

export async function resendInstallmentMessageAction(
  _previous: AdminFormState,
  form: FormData,
): Promise<AdminFormState> {
  const context = await requireStaff("orders.settle");
  const values = { sequence: sequenceOf(form), kind: text(form, "kind"), told: false };
  return planAction(context, form, "installment_message_requeued", (orderId, now) =>
    settleMessage(context, orderId, values, now),
  );
}

export async function confirmInstallmentMessageAction(
  _previous: AdminFormState,
  form: FormData,
): Promise<AdminFormState> {
  const context = await requireStaff("orders.settle");
  const values = { sequence: sequenceOf(form), kind: text(form, "kind"), told: true };
  return planAction(context, form, "installment_message_confirmed", (orderId, now) =>
    settleMessage(context, orderId, values, now),
  );
}

/** فتح التقسيط للعملاء أو إغلاقه. للمالك وحده، ولا يُفتح وشيء مما يلزمه ناقص. */
export async function switchInstallmentsAction(
  _previous: AdminFormState,
  form: FormData,
): Promise<AdminFormState> {
  const context = await requireStaff("sales.settings");
  const open = form.get("open") === "yes";
  const done = await switchInstallments(context, open, new Date());
  if (!done.ok) return failed(done.error.reason);
  const notice = open ? "installments_opened" : "installments_closed";
  redirect(`${ADMIN_ROUTES.installmentSettings}?done=${notice}`);
}
