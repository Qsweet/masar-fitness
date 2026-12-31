"use client";

import type { InstallmentField } from "@masar/domain";
import type { AdminDictionary } from "@/i18n/admin";
import { saveInstallmentSettingsAction } from "@/server/admin/actions/installment-settings";
import type { FormValues } from "@/server/admin/field-form";
import {
  formStyles,
  FormButton,
  FormFooter,
  FormTop,
  ReviewStep,
  useFieldForm,
  type FieldForm,
} from "../ui/field-form";
import { FieldGroup, FieldRow, TextField } from "../ui/fields";

type InstallmentsText = AdminDictionary["sales"]["installments"];

interface InstallmentsFormProps {
  readonly lockToken: string;
  readonly values: FormValues;
  readonly text: InstallmentsText;
  readonly errors: Readonly<Record<string, string>>;
}

interface NumberFieldProps {
  readonly form: FieldForm;
  readonly text: InstallmentsText;
  readonly name: InstallmentField;
}

function NumberField({ form, text, name }: NumberFieldProps) {
  return (
    <TextField
      id={`installments-${name}`}
      name={name}
      label={text.fields[name].label}
      hint={text.fields[name].hint}
      error={form.errorOf(name)}
      defaultValue={form.value(name)}
      inputMode="decimal"
      dir="ltr"
      autoComplete="off"
    />
  );
}

/** الدفعة الأولى والمهلتان، ثم عدد الأقساط لكل باقة. */
function InstallmentFields({ form, text }: Omit<NumberFieldProps, "name">) {
  return (
    <div key={form.state.stamp} className={formStyles.form}>
      <NumberField form={form} text={text} name="firstPayment" />
      <FieldGroup legend={text.groups.halfYear}>
        <FieldRow>
          <NumberField form={form} text={text} name="weeklyHalfYear" />
          <NumberField form={form} text={text} name="monthlyHalfYear" />
        </FieldRow>
      </FieldGroup>
      <FieldGroup legend={text.groups.year}>
        <FieldRow>
          <NumberField form={form} text={text} name="weeklyYear" />
          <NumberField form={form} text={text} name="monthlyYear" />
        </FieldRow>
      </FieldGroup>
      <FieldRow>
        <NumberField form={form} text={text} name="graceDays" />
        <NumberField form={form} text={text} name="freezeDays" />
      </FieldRow>
    </div>
  );
}

/** شروط التقسيط بخطوتين: الخادم يعيد عرض ما تغيّر، ولا يكتب إلا بعد التأكيد. */
export function InstallmentsForm({ lockToken, values, text, errors }: InstallmentsFormProps) {
  const form = useFieldForm(saveInstallmentSettingsAction, values, errors);
  const labels = {
    title: text.confirm.title,
    confirm: text.confirm.submit,
    edit: text.confirm.edit,
    consequences: [text.confirm.scope],
  };
  return (
    <form
      action={form.formAction}
      className={formStyles.form}
      noValidate
      data-step={form.state.step}
    >
      <FormTop form={form} />
      <input type="hidden" name="lockToken" value={lockToken} />
      {form.state.step === "confirm" ? (
        <ReviewStep form={form} labels={labels} />
      ) : (
        <>
          <InstallmentFields form={form} text={text} />
          <FormFooter form={form}>
            <FormButton form={form} intent="save">
              {text.review}
            </FormButton>
          </FormFooter>
        </>
      )}
    </form>
  );
}
