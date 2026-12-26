"use client";

import { SERVICE_CATEGORIES } from "@masar/domain";
import type { AdminDictionary } from "@/i18n/admin";
import { saveServiceCoachAction } from "@/server/admin/actions/services-coaches";
import type { FormValues } from "@/server/admin/field-form";
import { COACH_ACTIVE } from "@/server/admin/services/coach-form";
import { ImagePicker } from "../slider/image-picker";
import type { AssetOption } from "../slider/types";
import {
  FormButton,
  FormFooter,
  FormTop,
  formStyles,
  useFieldForm,
  type FieldForm,
} from "../ui/field-form";
import { CheckboxField, FieldRow, SelectField, TextAreaField, TextField } from "../ui/fields";
import { SettingsSection, SettingsStack } from "../ui/section";
import styles from "./services.module.css";

type Text = AdminDictionary["services"]["coaches"]["form"];

const ROWS = 3;

function bind(form: FieldForm, name: string) {
  return { id: `coach-${name}`, name, defaultValue: form.value(name), error: form.errorOf(name) };
}

function IdentitySection({
  form,
  text,
  categories,
}: {
  readonly form: FieldForm;
  readonly text: Text;
  readonly categories: AdminDictionary["services"]["categories"];
}) {
  return (
    <SettingsSection title={text.identityTitle} description={text.identityLead}>
      <FieldRow>
        <TextField {...bind(form, "nameAr")} label={text.nameAr} lang="ar" autoComplete="off" />
        <TextField
          {...bind(form, "nameEn")}
          label={text.nameEn}
          lang="en"
          dir="ltr"
          autoComplete="off"
        />
      </FieldRow>
      <SelectField
        {...bind(form, "category")}
        label={text.category}
        options={[
          { value: "", label: text.chooseCategory },
          ...SERVICE_CATEGORIES.map((value) => ({ value, label: categories[value] })),
        ]}
      />
      <CheckboxField
        id="coach-active"
        name="active"
        value={COACH_ACTIVE}
        defaultChecked={form.value("active") === COACH_ACTIVE}
        label={text.active}
      />
    </SettingsSection>
  );
}

function ProfileSection({
  form,
  assets,
  dictionary,
}: {
  readonly form: FieldForm;
  readonly assets: readonly AssetOption[];
  readonly dictionary: AdminDictionary;
}) {
  const { consent, form: text } = dictionary.services.coaches;
  return (
    <SettingsSection
      title={text.profileTitle}
      description={text.profileLead}
      aside={<p className={styles.note}>{consent}</p>}
    >
      <ImagePicker
        name="photo"
        legend={text.photo}
        hint={text.photoHint}
        assets={assets}
        value={form.value("photo")}
        error={form.errorOf("photo")}
        noneLabel={text.noPhoto}
        text={dictionary.slider}
      />
      <TextAreaField
        {...bind(form, "certificates")}
        label={text.certificates}
        hint={text.certificatesHint}
        rows={ROWS}
      />
      <FieldRow>
        <TextAreaField
          {...bind(form, "bioAr")}
          label={text.bioAr}
          hint={text.bioHint}
          rows={ROWS}
          lang="ar"
        />
        <TextAreaField
          {...bind(form, "bioEn")}
          label={text.bioEn}
          rows={ROWS}
          lang="en"
          dir="ltr"
        />
      </FieldRow>
    </SettingsSection>
  );
}

interface CoachFormProps {
  /** null = مدرب جديد. */
  readonly target: { readonly id: string; readonly updatedAt: string } | null;
  readonly values: FormValues;
  readonly assets: readonly AssetOption[];
  readonly dictionary: AdminDictionary;
}

/** ملف المدرب كما يراه العميل. لا حقل لجواله ولا راتبه ولا هويته (القرار 179). */
export function CoachForm({ target, values, assets, dictionary }: CoachFormProps) {
  const { coaches, categories } = dictionary.services;
  const form = useFieldForm(saveServiceCoachAction, values, dictionary.errors);
  return (
    <form
      action={form.formAction}
      className={formStyles.formStack}
      noValidate
      data-testid="coach-form"
    >
      <FormTop form={form} />
      {target === null ? null : (
        <>
          <input type="hidden" name="coachId" value={target.id} />
          <input type="hidden" name="updatedAt" value={target.updatedAt} />
        </>
      )}
      <div key={form.state.stamp}>
        <SettingsStack>
          <IdentitySection form={form} text={coaches.form} categories={categories} />
          <ProfileSection form={form} assets={assets} dictionary={dictionary} />
        </SettingsStack>
      </div>
      <FormFooter form={form}>
        <FormButton form={form} intent="save">
          {target === null ? coaches.form.create : coaches.form.save}
        </FormButton>
      </FormFooter>
    </form>
  );
}
