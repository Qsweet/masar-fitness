"use client";

import { BLOG_TOPICS } from "@masar/domain";
import type { AdminDictionary } from "@/i18n/admin";
import { fill } from "@/i18n/fill";
import type { FormValues } from "@/server/admin/field-form";
import { EDITOR_FIELDS as F } from "@/server/admin/blog/editor-names";
import { ImagePicker } from "../slider/image-picker";
import type { AssetOption } from "../slider/types";
import { CountedField } from "../ui/char-counter";
import {
  FormButton,
  FormTop,
  formStyles,
  hasUnsaved,
  useFieldForm,
  type FieldForm,
  type FieldFormAction,
} from "../ui/field-form";
import { SelectField, TextAreaField, TextField } from "../ui/fields";
import { SaveBar } from "../ui/save-bar";
import { SettingsSection, SettingsStack } from "../ui/section";
import { EditorBlocks } from "./editor-blocks";
import styles from "./blog.module.css";

/** حدود العدّادات كما يفحصها الخادم (`content/blog/schema.ts`). */
export interface EditorLimits {
  readonly title: number;
  readonly metaTitle: number;
  readonly description: number;
}

interface EditorProps {
  readonly action: FieldFormAction;
  readonly values: FormValues;
  readonly locale: "ar" | "en";
  readonly limits: EditorLimits;
  readonly authors: readonly { readonly value: string; readonly label: string }[];
  readonly assets: readonly AssetOption[];
  readonly canEdit: boolean;
  readonly dictionary: AdminDictionary;
}

interface Shared {
  readonly form: FieldForm;
  readonly props: EditorProps;
}

function bind(form: FieldForm, name: string) {
  return { id: `blog-${name}`, name, defaultValue: form.value(name), error: form.errorOf(name) };
}

function Counted({
  form,
  props,
  name,
  label,
  limit,
  multiline,
}: Shared & {
  readonly name: string;
  readonly label: string;
  readonly limit: number;
  readonly multiline: boolean;
}) {
  const { locale, dictionary } = props;
  return (
    <CountedField
      {...bind(form, name)}
      label={label}
      limit={limit}
      counterText={(count) =>
        fill(dictionary.blog.editor.counter, { count: String(count), limit: String(limit) })
      }
      multiline={multiline}
      dir={locale === "ar" ? "rtl" : "ltr"}
      lang={locale}
      readOnly={!props.canEdit}
    />
  );
}

function ArticleSection({ form, props }: Shared) {
  const text = props.dictionary.blog;
  return (
    <SettingsSection title={text.editor.articleTitle} description={text.editor.articleLead}>
      <SelectField
        {...bind(form, F.topic)}
        label={text.editor.topic}
        options={BLOG_TOPICS.map((topic) => ({ value: topic, label: text.topics[topic] }))}
      />
      <SelectField
        {...bind(form, F.authorId)}
        label={text.editor.author}
        hint={text.editor.authorHint}
        options={[{ value: "", label: text.editor.authorClub }, ...props.authors]}
      />
    </SettingsSection>
  );
}

function MetaSection({ form, props }: Shared) {
  const text = props.dictionary.blog.editor;
  const { limits, locale } = props;
  const dir = locale === "ar" ? "rtl" : "ltr";
  return (
    <SettingsSection title={text.metaTitle} description={text.metaLead}>
      <Counted
        form={form}
        props={props}
        name={F.title}
        label={text.title}
        limit={limits.title}
        multiline={false}
      />
      <Counted
        form={form}
        props={props}
        name={F.metaTitle}
        label={text.seoTitle}
        limit={limits.metaTitle}
        multiline={false}
      />
      <p className={styles.note}>{text.seoTitleHint}</p>
      <Counted
        form={form}
        props={props}
        name={F.description}
        label={text.description}
        limit={limits.description}
        multiline
      />
      <TextAreaField
        {...bind(form, F.summary)}
        label={text.summary}
        hint={text.summaryHint}
        rows={3}
        lang={locale}
        dir={dir}
      />
      <TextAreaField
        {...bind(form, F.takeaways)}
        label={text.takeaways}
        hint={text.takeawaysHint}
        rows={5}
        lang={locale}
        dir={dir}
      />
    </SettingsSection>
  );
}

function CoverSection({ form, props }: Shared) {
  const { dictionary, locale } = props;
  const text = dictionary.blog.editor;
  return (
    <SettingsSection title={text.coverTitle} description={text.coverLead}>
      <ImagePicker
        name={F.coverId}
        legend={text.coverTitle}
        hint={text.coverLead}
        assets={props.assets}
        value={form.value(F.coverId)}
        error={form.errorOf(F.coverId)}
        noneLabel={text.noCover}
        text={dictionary.slider}
      />
      <TextField
        {...bind(form, F.coverAlt)}
        label={text.coverAlt}
        lang={locale}
        dir={locale === "ar" ? "rtl" : "ltr"}
      />
    </SettingsSection>
  );
}

/**
 * محرر المقال بعدّة النماذج v2 (القرار 121): بيانات المقال، والعنوان والوصف بعدّاداتها، والغلاف، والكتل،
 * وشريط الحفظ. كل حفظ نسخة جديدة؛ والعمليات البنيوية على الكتل تبقي الشريط ظاهرًا حتى الحفظ.
 */
export function BlogEditorForm(props: EditorProps) {
  const { dictionary, canEdit } = props;
  const text = dictionary.blog.editor;
  const form = useFieldForm(props.action, props.values, dictionary.errors);
  const shared = { form, props };
  const unsaved = hasUnsaved(form.state) || form.value(F.structure) === "1";
  return (
    <form action={form.formAction} className={formStyles.form} noValidate data-testid="blog-editor">
      <FormTop form={form} />
      {[F.id, F.lockToken, F.locale, F.structure].map((name) => (
        <input key={name} type="hidden" name={name} value={form.value(name)} />
      ))}
      <fieldset key={form.state.stamp} className={styles.fieldset} disabled={!canEdit}>
        <SettingsStack>
          <ArticleSection {...shared} />
          <MetaSection {...shared} />
          <CoverSection {...shared} />
          <SettingsSection title={text.bodyTitle} description={text.bodyLead}>
            <EditorBlocks
              form={form}
              text={text}
              assets={props.assets}
              lang={props.locale}
              canEdit={canEdit}
            />
          </SettingsSection>
        </SettingsStack>
      </fieldset>
      {canEdit ? (
        <SaveBar unsaved={unsaved}>
          <FormButton form={form} intent="save">
            {text.save}
          </FormButton>
          <span className={styles.note}>{text.saveNote}</span>
        </SaveBar>
      ) : (
        <p className={styles.note}>{text.readOnly}</p>
      )}
    </form>
  );
}
