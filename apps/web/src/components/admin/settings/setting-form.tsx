"use client";

import type { FieldSpec } from "@masar/domain";
import type { AdminDictionary } from "@/i18n/admin";
import type { SettingText } from "@/i18n/admin/settings-ar";
import { saveSettingAction } from "@/server/admin/actions/content-settings";
import type { FormValues } from "@/server/admin/field-form";
import { FormButton, FormFooter, FormTop, formStyles, useFieldForm } from "../ui/field-form";
import { buttonClass } from "../ui/kit";
import { ListEditor } from "./list-editor";
import { SettingField, type FieldContext } from "./setting-fields";
import styles from "./settings.module.css";

interface SettingFormProps {
  readonly id: string;
  readonly shape: Readonly<Record<string, FieldSpec>>;
  readonly values: FormValues;
  readonly lockToken: string;
  /** في المسودة تجاوز لهذا الإعداد: يظهر «عودة إلى الافتراضي». */
  readonly overridden: boolean;
  readonly canEdit: boolean;
  readonly text: SettingText;
  readonly ui: AdminDictionary["settings"]["form"];
  readonly locales: AdminDictionary["content"]["locales"];
  readonly errors: Readonly<Record<string, string>>;
}

/**
 * نموذج إعداد منظَّم واحد (ADMIN_A3_CONTENT §9): حقوله من شكله، وقوائمه تُضاف وتُحذف وتُرتَّب، والحفظ
 * في المسودة بشريط الحفظ v2. ما كُتب يعود عند الرفض بخطأ كل حقل بجانبه.
 */
export function SettingForm(props: SettingFormProps) {
  const { id, shape, values, text, ui, canEdit } = props;
  const form = useFieldForm(saveSettingAction, values, props.errors);
  const context: FieldContext = {
    text,
    ui,
    locales: props.locales,
    form,
    valueOf: (name) => form.state.values[name] ?? "",
  };
  return (
    <form action={form.formAction} className={formStyles.form} noValidate>
      <FormTop form={form} />
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="lockToken" value={props.lockToken} />
      <fieldset key={form.state.stamp} className={styles.fields} disabled={!canEdit}>
        {Object.entries(shape).map(([name, spec]) =>
          spec.kind === "list" ? (
            <ListEditor key={name} spec={spec} name={name} context={context} />
          ) : (
            <SettingField key={name} spec={spec} name={name} source={name} context={context} />
          ),
        )}
      </fieldset>
      {canEdit ? (
        <FormFooter form={form}>
          <FormButton form={form} intent="save">
            {ui.save}
          </FormButton>
          {props.overridden ? (
            <button
              type="submit"
              name="revert"
              value="1"
              formNoValidate
              disabled={form.pending}
              className={buttonClass({ variant: "ghost" })}
              title={ui.revertNote}
            >
              {ui.revert}
            </button>
          ) : null}
          <span className={styles.note}>{ui.saveNote}</span>
        </FormFooter>
      ) : (
        <p className={styles.note}>{ui.readOnly}</p>
      )}
    </form>
  );
}
