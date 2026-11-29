"use client";

import type { AdminDictionary } from "@/i18n/admin";
import type { FormValues } from "@/server/admin/field-form";
import { CHECKED, PERSON_FIELDS as F } from "@/server/admin/blog/people-names";
import { ImagePicker } from "../slider/image-picker";
import type { AssetOption } from "../slider/types";
import {
  FormButton,
  FormFooter,
  FormTop,
  formStyles,
  useFieldForm,
  type FieldForm,
  type FieldFormAction,
} from "../ui/field-form";
import { CheckboxField, FieldRow, SelectField, TextAreaField, TextField } from "../ui/fields";
import { SettingsSection, SettingsStack } from "../ui/section";
import styles from "./blog.module.css";

type Text = AdminDictionary["blog"]["people"]["form"];

const BIO_ROWS = 4;

function bind(form: FieldForm, name: string) {
  return { id: `person-${name}`, name, defaultValue: form.value(name), error: form.errorOf(name) };
}

function Pair({
  form,
  ar,
  en,
  labels,
  multiline,
}: {
  readonly form: FieldForm;
  readonly ar: string;
  readonly en: string;
  readonly labels: readonly [string, string];
  readonly multiline?: boolean;
}) {
  const Field = multiline === true ? TextAreaField : TextField;
  const rows = multiline === true ? { rows: BIO_ROWS } : {};
  return (
    <FieldRow>
      <Field {...bind(form, ar)} label={labels[0]} lang="ar" dir="rtl" {...rows} />
      <Field {...bind(form, en)} label={labels[1]} lang="en" dir="ltr" {...rows} />
    </FieldRow>
  );
}

function Check({ form, name, label }: { form: FieldForm; name: string; label: string }) {
  return (
    <CheckboxField
      id={`person-${name}`}
      name={name}
      value={CHECKED}
      defaultChecked={form.value(name) === CHECKED}
      label={label}
    />
  );
}

function IdentitySection({ form, text }: { form: FieldForm; text: Text }) {
  return (
    <SettingsSection title={text.identityTitle} description={text.identityLead}>
      <TextField
        {...bind(form, F.slug)}
        label={text.slug}
        hint={text.slugHint}
        dir="ltr"
        autoComplete="off"
      />
      <Pair form={form} ar={F.nameAr} en={F.nameEn} labels={[text.nameAr, text.nameEn]} />
      <Pair form={form} ar={F.roleAr} en={F.roleEn} labels={[text.roleAr, text.roleEn]} />
      <Pair
        form={form}
        ar={F.credentialsAr}
        en={F.credentialsEn}
        labels={[text.credentialsAr, text.credentialsEn]}
      />
      <p className={styles.note}>{text.credentialsHint}</p>
      <Pair form={form} ar={F.bioAr} en={F.bioEn} labels={[text.bioAr, text.bioEn]} multiline />
    </SettingsSection>
  );
}

function RoleSection({
  form,
  text,
  staff,
}: {
  readonly form: FieldForm;
  readonly text: Text;
  readonly staff: readonly { readonly value: string; readonly label: string }[];
}) {
  return (
    <SettingsSection title={text.roleTitle} description={text.roleLead}>
      <Check form={form} name={F.canAuthor} label={text.canAuthor} />
      <Check form={form} name={F.canReview} label={text.canReview} />
      {form.errorOf(F.canReview) === undefined ? null : (
        <p className={styles.note} role="alert">
          {form.errorOf(F.canReview)}
        </p>
      )}
      <SelectField
        {...bind(form, F.staffUserId)}
        label={text.staff}
        hint={text.staffHint}
        options={[{ value: "", label: text.staffNone }, ...staff]}
      />
    </SettingsSection>
  );
}

function PublicSection({
  form,
  text,
  consentNote,
}: {
  readonly form: FieldForm;
  readonly text: Text;
  readonly consentNote: string | null;
}) {
  return (
    <SettingsSection title={text.publicTitle} description={text.publicLead}>
      <Check form={form} name={F.active} label={text.active} />
      <Check form={form} name={F.consent} label={text.consent} />
      {consentNote === null ? null : <p className={styles.note}>{consentNote}</p>}
    </SettingsSection>
  );
}

/**
 * نموذج الشخص (القرار 123) بعدّة النماذج v2: الهوية باللغتين، والصورة، والدور والحساب المربوط، والظهور
 * والموافقة. لا يُكتب إلا ما أرسله المالك؛ الظهور للعامة نشطًا موافقًا فقط.
 */
export function PersonForm(props: {
  readonly action: FieldFormAction;
  readonly values: FormValues;
  readonly assets: readonly AssetOption[];
  readonly staff: readonly { readonly value: string; readonly label: string }[];
  readonly consentNote: string | null;
  readonly dictionary: AdminDictionary;
}) {
  const { dictionary } = props;
  const text = dictionary.blog.people.form;
  const form = useFieldForm(props.action, props.values, dictionary.errors);
  return (
    <form action={form.formAction} className={formStyles.form} noValidate data-testid="person-form">
      <FormTop form={form} />
      <input type="hidden" name={F.id} value={form.value(F.id)} />
      <input type="hidden" name={F.lockToken} value={form.value(F.lockToken)} />
      <div key={form.state.stamp}>
        <SettingsStack>
          <IdentitySection form={form} text={text} />
          <SettingsSection title={text.photoTitle} description={text.photoLead}>
            <ImagePicker
              name={F.photoId}
              legend={text.photoTitle}
              hint={text.photoLead}
              assets={props.assets}
              value={form.value(F.photoId)}
              error={form.errorOf(F.photoId)}
              noneLabel={text.noPhoto}
              text={dictionary.slider}
            />
          </SettingsSection>
          <RoleSection form={form} text={text} staff={props.staff} />
          <PublicSection form={form} text={text} consentNote={props.consentNote} />
        </SettingsStack>
      </div>
      <FormFooter form={form}>
        <FormButton form={form} intent="save">
          {form.value(F.id) === "" ? text.create : text.save}
        </FormButton>
      </FormFooter>
    </form>
  );
}
