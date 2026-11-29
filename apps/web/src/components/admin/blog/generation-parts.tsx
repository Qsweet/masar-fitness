"use client";

import type { AdminDictionary } from "@/i18n/admin";
import type { FormValues } from "@/server/admin/field-form";
import {
  FormButton,
  FormFooter,
  FormTop,
  formStyles,
  useFieldForm,
  type FieldFormAction,
} from "../ui/field-form";
import { FieldRow, TextField } from "../ui/fields";

/** سقف الإنفاق الشهري بالسنت ووتيرة المسودات (القرار 125)، للمالك وحده. */
export function GenerationSettingsForm({
  action,
  values,
  dictionary,
}: {
  readonly action: FieldFormAction;
  readonly values: FormValues;
  readonly dictionary: AdminDictionary;
}) {
  const text = dictionary.blog.generation;
  const form = useFieldForm(action, values, dictionary.errors);
  const field = (name: "cap" | "cadence") => ({
    id: `generation-${name}`,
    name,
    defaultValue: form.value(name),
    error: form.errorOf(name),
    inputMode: "numeric" as const,
    dir: "ltr" as const,
    autoComplete: "off",
  });
  return (
    <form
      action={form.formAction}
      className={formStyles.form}
      noValidate
      data-testid="generation-form"
    >
      <FormTop form={form} />
      <FieldRow key={form.state.stamp}>
        <TextField {...field("cap")} label={text.cap} hint={text.capHint} />
        <TextField {...field("cadence")} label={text.cadence} hint={text.cadenceHint} />
      </FieldRow>
      <FormFooter form={form}>
        <FormButton form={form} intent="save">
          {text.save}
        </FormButton>
      </FormFooter>
    </form>
  );
}
