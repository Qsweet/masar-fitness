"use server";

import type { PhoneRevealTarget } from "@masar/db";
import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { customerPath } from "@/config/admin";
import { failed, idField, textField, type AdminFormState } from "../form";
import { requireStaff } from "../guard";
import { lookupCustomer, revealPhone, unlockCustomer } from "../sales/customers";
import { revealLeadPhone } from "../sales/leads";
import type { RevealState } from "../sales/form-state";

const INVALID = "sales.invalid_request";
/** أطول ما يُكتب به جوال (بادئة دولية ومسافات وشرطات)؛ الأطول يُرفض قبل أي تحليل. */
const MOBILE_INPUT_LENGTH = 32;
const SOURCE_INPUT_LENGTH = 16;

/**
 * البحث بالجوال الكامل: POST، فالرقم لا يدخل رابطًا ولا سجل وصول. المطابقة تامة، والنتيجة تحويل إلى
 * صفحة العميل بمعرّفه لا برقمه.
 */
export async function lookupCustomerAction(
  _previous: AdminFormState,
  formData: FormData,
): Promise<AdminFormState> {
  const context = await requireStaff("customers.read");
  const mobile = textField(formData, "mobile", MOBILE_INPUT_LENGTH);
  const found = await lookupCustomer(context, mobile);
  if (!found.ok) {
    return failed(found.error.reason);
  }
  redirect(customerPath(found.value));
}

function revealTarget(formData: FormData): PhoneRevealTarget | null {
  const source = textField(formData, "source", SOURCE_INPUT_LENGTH);
  const id = idField(formData, "id");
  if (id === null) {
    return null;
  }
  if (source === "order") {
    return { source, orderId: id };
  }
  return source === "customer" ? { source, customerId: id } : null;
}

/** طلب زائر (القرار 162): المصدر `lead` ومعرّف الطلب. */
function leadTarget(formData: FormData): string | null {
  return textField(formData, "source", SOURCE_INPUT_LENGTH) === "lead"
    ? idField(formData, "id")
    : null;
}

/**
 * كشف الجوال الكامل: الرقم يرجع في حالة النموذج فقط، وكل كشف يكتب سطر تدقيق باسم الموظف في المعاملة
 * نفسها. من لا يملك الصلاحية يرد عليه الحارس 404.
 */
export async function revealPhoneAction(
  _previous: RevealState,
  formData: FormData,
): Promise<RevealState> {
  const context = await requireStaff("customers.reveal_phone");
  const leadId = leadTarget(formData);
  const target = leadId === null ? revealTarget(formData) : null;
  if (leadId === null && target === null) {
    return { error: INVALID, phone: null };
  }
  const revealed =
    target === null
      ? await revealLeadPhone(context, leadId ?? "", new Date())
      : await revealPhone(context, target, new Date());
  return revealed.ok
    ? { error: null, phone: revealed.value }
    : { error: revealed.error.reason, phone: null };
}

/** يفك قفل دخول عميل بلغ حد المحاولات (EA-008): يطلبه من الاستقبال حين يُقفل حسابه. */
export async function unlockCustomerSignInAction(formData: FormData): Promise<void> {
  const context = await requireStaff("customers.unlock_sign_in");
  const customerId = idField(formData, "customerId");
  if (customerId === null || !(await unlockCustomer(context, customerId, new Date()))) {
    notFound();
  }
  revalidatePath(customerPath(customerId));
}
