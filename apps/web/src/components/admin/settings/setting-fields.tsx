"use client";

import {
  BOOL_ON,
  fieldPath,
  type ChoiceSpec,
  type FieldSpec,
  type LocalizedSpec,
  type TextSpec,
} from "@masar/domain";
import type { AdminDictionary } from "@/i18n/admin";
import type { SettingText } from "@/i18n/admin/settings-ar";
import { fill } from "@/i18n/fill";
import { CountedField } from "../ui/char-counter";
import type { FieldForm } from "../ui/field-form";
import {
  CheckboxField,
  DateField,
  FieldGroup,
  FieldRow,
  SelectField,
  TextField,
} from "../ui/fields";
import { uiStyles } from "../ui/ui-styles";
import { fieldHint, fieldId, fieldLabel, optionLabel } from "./labels";

/** ما يحتاجه رسم حقل: نصوص الإعداد وعدّة النموذج، ومصدر القيم (المسطّحة). */
export interface FieldContext {
  readonly text: SettingText;
  readonly ui: AdminDictionary["settings"]["form"];
  readonly locales: AdminDictionary["content"]["locales"];
  readonly form: FieldForm;
  /** قيمة حقل باسمه في القيم التي رُسم منها النموذج. */
  readonly valueOf: (name: string) => string;
}

export interface FieldProps {
  readonly spec: FieldSpec;
  /** اسم الحقل في النموذج الآن (فهرسه الحالي في القائمة). */
  readonly name: string;
  /** اسمه في القيم المرسومة (فهرسه الأصلي)، أو null لبند جديد: مصدر القيمة والخطأ. */
  readonly source: string | null;
  readonly context: FieldContext;
}

const LOCALES = ["ar", "en"] as const;
const DIRECTIONS = { ar: "rtl", en: "ltr" } as const;
const NUMERIC_FORMATS: readonly string[] = ["digits", "int", "year"];

function initial({ source, context }: FieldProps, suffix = ""): string {
  return source === null ? "" : context.valueOf(`${source}${suffix}`);
}

function errorOf({ source, context }: FieldProps, suffix = ""): string | undefined {
  return source === null ? undefined : context.form.errorOf(`${source}${suffix}`);
}

function TextInput(props: FieldProps & { readonly spec: TextSpec }) {
  const { spec, name, context } = props;
  const shared = {
    id: fieldId(name),
    name,
    label: fieldLabel(context.text, name),
    hint: fieldHint(context.text, name),
    error: errorOf(props),
    defaultValue: initial(props),
  };
  if (spec.format === "date") {
    return <DateField {...shared} dir="ltr" />;
  }
  return (
    <TextField
      {...shared}
      type={spec.format === "time" ? "time" : "text"}
      dir={spec.format === "plain" ? undefined : "ltr"}
      inputMode={NUMERIC_FORMATS.includes(spec.format) ? "numeric" : undefined}
      autoComplete="off"
    />
  );
}

function LocalizedInput(props: FieldProps & { readonly spec: LocalizedSpec }) {
  const { spec, name, context } = props;
  const label = fieldLabel(context.text, name);
  const hint = fieldHint(context.text, name);
  return (
    <div className={uiStyles.field}>
      <FieldRow>
        {LOCALES.map((locale) => (
          <CountedField
            key={locale}
            id={fieldId(fieldPath(name, locale))}
            name={fieldPath(name, locale)}
            label={fill(context.ui.localized, { label, locale: context.locales[locale] })}
            defaultValue={initial(props, `.${locale}`)}
            limit={spec.max}
            counterText={(count) =>
              fill(context.ui.counter, { count: String(count), limit: String(spec.max) })
            }
            multiline={spec.multiline || spec.max > LONG_TEXT}
            dir={DIRECTIONS[locale]}
            lang={locale}
            error={errorOf(props, `.${locale}`)}
          />
        ))}
      </FieldRow>
      {hint === undefined ? null : <p className={uiStyles.hint}>{hint}</p>}
    </div>
  );
}

/** نص أطول من سطر عنوان يُحرَّر في مربع متعدد الأسطر. */
const LONG_TEXT = 120;

function BoolInput(props: FieldProps) {
  const { name, context } = props;
  const error = errorOf(props);
  return (
    <div className={uiStyles.field}>
      <CheckboxField
        id={fieldId(name)}
        name={name}
        value={BOOL_ON}
        label={fieldLabel(context.text, name)}
        hint={fieldHint(context.text, name)}
        defaultChecked={initial(props) === BOOL_ON}
      />
      {error === undefined ? null : <p className={uiStyles.fieldError}>{error}</p>}
    </div>
  );
}

function ChoiceInput(props: FieldProps & { readonly spec: ChoiceSpec }) {
  const { spec, name, context } = props;
  const value = initial(props);
  return (
    <SelectField
      id={fieldId(name)}
      name={name}
      label={fieldLabel(context.text, name)}
      hint={fieldHint(context.text, name)}
      error={errorOf(props)}
      defaultValue={value === "" ? (spec.options[0] ?? "") : value}
      options={spec.options.map((option) => ({
        value: option,
        label: optionLabel(context.text, name, option),
      }))}
    />
  );
}

/** حقول شكل متتالية: كل حقل باسمه تحت الأب. */
export function ShapeFields({
  shape,
  name,
  source,
  context,
}: {
  readonly shape: Readonly<Record<string, FieldSpec>>;
  readonly name: string;
  readonly source: string | null;
  readonly context: FieldContext;
}) {
  return Object.entries(shape).map(([key, spec]) => (
    <SettingField
      key={key}
      spec={spec}
      name={fieldPath(name, key)}
      source={source === null ? null : fieldPath(source, key)}
      context={context}
    />
  ));
}

/** حقل واحد بنوعه. القوائم تُرسم في `ListEditor` (لا قائمة داخل قائمة). */
export function SettingField(props: FieldProps) {
  const { spec, name, source, context } = props;
  switch (spec.kind) {
    case "text":
      return <TextInput {...props} spec={spec} />;
    case "localized":
      return <LocalizedInput {...props} spec={spec} />;
    case "bool":
      return <BoolInput {...props} />;
    case "choice":
      return <ChoiceInput {...props} spec={spec} />;
    case "group":
      return (
        <FieldGroup legend={fieldLabel(context.text, name)} hint={fieldHint(context.text, name)}>
          <FieldRow>
            <ShapeFields shape={spec.shape} name={name} source={source} context={context} />
          </FieldRow>
        </FieldGroup>
      );
    case "list":
      return null;
  }
}
