"use client";

import { BLOG_TOPICS } from "@masar/domain";
import type { AdminDictionary } from "@/i18n/admin";
import {
  FormButton,
  FormFooter,
  FormTop,
  formStyles,
  useFieldForm,
  type FieldForm,
  type FieldFormAction,
} from "../ui/field-form";
import { SelectField, TextAreaField, TextField } from "../ui/fields";
import { SettingsSection, SettingsStack } from "../ui/section";

function bind(form: FieldForm, name: string) {
  return {
    id: `blog-new-${name}`,
    name,
    defaultValue: form.value(name),
    error: form.errorOf(name),
  };
}

/** مقال جديد (القرار 121): المعرّف والموضوع والعنوان والوصف والقسم الأول، ثم يكمله المحرر. */
export function CreateArticleForm({
  action,
  dictionary,
}: {
  readonly action: FieldFormAction;
  readonly dictionary: AdminDictionary;
}) {
  const form = useFieldForm(action, { topic: "training" }, dictionary.errors);
  const text = dictionary.blog;
  return (
    <form action={form.formAction} className={formStyles.form} noValidate data-testid="blog-new">
      <FormTop form={form} />
      <SettingsStack>
        <SettingsSection title={text.create.title} description={text.create.lead}>
          <TextField
            {...bind(form, "slug")}
            label={text.create.slug}
            hint={text.create.slugHint}
            dir="ltr"
            autoComplete="off"
          />
          <SelectField
            {...bind(form, "topic")}
            label={text.create.topic}
            options={BLOG_TOPICS.map((topic) => ({ value: topic, label: text.topics[topic] }))}
          />
          <TextField {...bind(form, "title")} label={text.editor.title} />
          <TextAreaField
            {...bind(form, "description")}
            label={text.editor.description}
            hint={text.editor.descriptionHint}
            rows={2}
          />
          <TextField {...bind(form, "heading")} label={text.create.heading} />
          <TextAreaField {...bind(form, "paragraph")} label={text.create.paragraph} rows={4} />
        </SettingsSection>
      </SettingsStack>
      <FormFooter form={form}>
        <FormButton form={form} intent="save">
          {text.create.submit}
        </FormButton>
      </FormFooter>
    </form>
  );
}
