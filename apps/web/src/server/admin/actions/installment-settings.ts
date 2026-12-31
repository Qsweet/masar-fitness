"use server";

import {
  countField,
  INSTALLMENT_FREQUENCIES,
  INSTALLMENT_TERMS,
  type InstallmentField,
  type InstallmentSettings,
} from "@masar/domain";
import { redirect } from "next/navigation";
import { ADMIN_ROUTES } from "@/config/admin";
import { getAdminDictionary } from "@/i18n/admin";
import { fill } from "@/i18n/fill";
import {
  formIntent,
  readFormValues,
  rejectedForm,
  reviewForm,
  type FieldFormState,
} from "../field-form";
import { textField } from "../form";
import { requireStaff } from "../guard";
import {
  INSTALLMENT_LIMITS,
  installmentValues,
  saveInstallmentSettings,
} from "../sales/installments";

const TOKEN_INPUT_LENGTH = 32;

/** سطر لكل حقل تغيّر: القديم والجديد. */
function reviewLines(
  current: InstallmentSettings,
  next: InstallmentSettings,
): FieldFormState["review"] {
  const { fields, groups, confirm } = getAdminDictionary().sales.installments;
  const before = installmentValues(current);
  const after = installmentValues(next);
  const label = (field: InstallmentField): string => {
    const text = fields[field].label;
    const term = INSTALLMENT_TERMS.find((candidate) =>
      INSTALLMENT_FREQUENCIES.some((frequency) => countField(candidate, frequency) === field),
    );
    return term === undefined ? text : fill(confirm.count, { group: groups[term], label: text });
  };
  return (Object.keys(INSTALLMENT_LIMITS) as InstallmentField[])
    .filter((field) => before[field] !== after[field])
    .map((field) => [
      label(field),
      fill(confirm.change, { before: before[field], after: after[field] }),
    ]);
}

/** حفظ شروط التقسيط بخطوتين: «راجع» تعرض ما تغيّر ولا تكتب، و«أكّد» تحفظ. للمالك وحده. */
export async function saveInstallmentSettingsAction(
  previous: FieldFormState,
  formData: FormData,
): Promise<FieldFormState> {
  const context = await requireStaff("sales.settings");
  const intent = formIntent(formData);
  if (intent === "edit") {
    return rejectedForm(previous.values, { error: null, fields: {} });
  }
  const values = readFormValues(formData, INSTALLMENT_LIMITS);
  const lockToken = textField(formData, "lockToken", TOKEN_INPUT_LENGTH);
  const saved = await saveInstallmentSettings(context, { lockToken, values, intent }, new Date());
  if (!saved.ok) {
    return rejectedForm(values, saved.error);
  }
  if (saved.value.kind === "review") {
    return reviewForm(values, reviewLines(saved.value.current, saved.value.next));
  }
  redirect(`${ADMIN_ROUTES.installmentSettings}?done=installment_settings_updated`);
}
