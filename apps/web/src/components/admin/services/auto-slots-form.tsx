"use client";

import type { AdminDictionary } from "@/i18n/admin";
import { saveCoachAutoSlotsAction } from "@/server/admin/actions/services-coaches";
import type { FormValues } from "@/server/admin/field-form";
import { AUTO_SLOTS_ON } from "@/server/admin/services/coach-form";
import { FormButton, FormFooter, FormTop, formStyles, useFieldForm } from "../ui/field-form";
import { CheckboxField, FieldRow, TextField } from "../ui/fields";
import { SettingsSection, SettingsStack } from "../ui/section";
import styles from "./services.module.css";

interface AutoSlotsFormProps {
  readonly target: { readonly id: string; readonly updatedAt: string };
  readonly values: FormValues;
  readonly text: AdminDictionary["services"]["coaches"]["auto"];
  /** كم موعدًا مفتوحًا الآن، أو null والمواعيد التلقائية مطفأة. */
  readonly status: string | null;
  readonly errors: Readonly<Record<string, string>>;
}

/** المواعيد تلقائيًا من ساعات العمل (القرار 189): زر ومدة الموعد وعدد الأماكن. */
export function AutoSlotsForm({ target, values, text, status, errors }: AutoSlotsFormProps) {
  const form = useFieldForm(saveCoachAutoSlotsAction, values, errors);
  return (
    <form
      action={form.formAction}
      className={formStyles.formStack}
      noValidate
      data-testid="auto-slots-form"
    >
      <FormTop form={form} />
      <input type="hidden" name="coachId" value={target.id} />
      <input type="hidden" name="updatedAt" value={target.updatedAt} />
      <div key={form.state.stamp}>
        <SettingsStack>
          <SettingsSection title={text.title} description={text.lead}>
            <CheckboxField
              id="auto-enabled"
              name="enabled"
              value={AUTO_SLOTS_ON}
              defaultChecked={form.value("enabled") === AUTO_SLOTS_ON}
              label={text.enabled}
              hint={text.enabledHint}
            />
            <FieldRow>
              {(["minutes", "capacity"] as const).map((name) => (
                <TextField
                  key={name}
                  id={`auto-${name}`}
                  name={name}
                  label={text[name]}
                  inputMode="numeric"
                  autoComplete="off"
                  defaultValue={form.value(name)}
                  error={form.errorOf(name)}
                />
              ))}
            </FieldRow>
            {status === null ? null : <p className={styles.note}>{status}</p>}
          </SettingsSection>
        </SettingsStack>
      </div>
      <FormFooter form={form}>
        <FormButton form={form} intent="save">
          {text.save}
        </FormButton>
      </FormFooter>
    </form>
  );
}
