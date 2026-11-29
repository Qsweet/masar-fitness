"use client";

import type { AdminDictionary } from "@/i18n/admin";
import { fill } from "@/i18n/fill";
import type { FormValues } from "@/server/admin/field-form";
import {
  REFERENCE_COUNT,
  referenceName,
  type ReferenceField,
} from "@/server/admin/blog/references-names";
import {
  FormButton,
  FormTop,
  formStyles,
  hasUnsaved,
  useFieldForm,
  type FieldForm,
  type FieldFormAction,
} from "../ui/field-form";
import { FieldRow, TextAreaField, TextField } from "../ui/fields";
import { Badge, buttonClass } from "../ui/kit";
import { SaveBar } from "../ui/save-bar";
import styles from "./blog.module.css";

type Text = AdminDictionary["blog"]["references"];

const EXCERPT_ROWS = 3;

function bind(form: FieldForm, index: number, field: ReferenceField) {
  const name = referenceName(index, field);
  return {
    id: `ref-${String(index)}-${field}`,
    name,
    defaultValue: form.value(name),
    error: form.errorOf(name),
  };
}

function Op({ op, label, form }: { op: string; label: string; form: FieldForm }) {
  return (
    <button
      type="submit"
      name="op"
      value={op}
      formNoValidate
      disabled={form.pending}
      className={buttonClass({ variant: "ghost", size: "small" })}
    >
      {label}
    </button>
  );
}

function ReferenceHead({
  form,
  index,
  text,
  verified,
}: {
  readonly form: FieldForm;
  readonly index: number;
  readonly text: Text;
  readonly verified: boolean | undefined;
}) {
  return (
    <div className={styles.blockHead}>
      <span className={styles.blockKind} aria-hidden="true">
        {fill(text.itemTitle, { n: String(index + 1) })}
      </span>
      {verified === undefined ? null : (
        <Badge tone={verified ? "success" : "warning"}>
          {verified ? text.verified : text.unverified}
        </Badge>
      )}
      <span className={styles.blockTools}>
        <Op op={`up:${String(index)}`} label={text.moveUp} form={form} />
        <Op op={`remove:${String(index)}`} label={text.remove} form={form} />
      </span>
    </div>
  );
}

function ReferenceCard({
  form,
  index,
  text,
  verified,
}: {
  readonly form: FieldForm;
  readonly index: number;
  readonly text: Text;
  /** حالة التحقق كما في النسخة المحفوظة؛ undefined بعد تغيير الترتيب قبل الحفظ */
  readonly verified: boolean | undefined;
}) {
  const latin = { dir: "ltr", autoComplete: "off" } as const;
  return (
    <fieldset className={styles.block} data-testid="blog-reference">
      <legend className="sr-only">{fill(text.itemTitle, { n: String(index + 1) })}</legend>
      <ReferenceHead form={form} index={index} text={text} verified={verified} />
      <TextField {...bind(form, index, "url")} label={text.url} {...latin} />
      <TextField {...bind(form, index, "title")} label={text.titleField} {...latin} />
      <FieldRow>
        <TextField
          {...bind(form, index, "publisherAr")}
          label={text.publisherAr}
          hint={text.publisherHint}
        />
        <TextField {...bind(form, index, "publisherEn")} label={text.publisherEn} {...latin} />
      </FieldRow>
      <FieldRow>
        <TextField
          {...bind(form, index, "year")}
          label={text.year}
          inputMode="numeric"
          {...latin}
        />
        <TextField {...bind(form, index, "lang")} label={text.lang} {...latin} />
        <TextField
          {...bind(form, index, "accessed")}
          label={text.accessed}
          type="date"
          {...latin}
        />
      </FieldRow>
      <TextAreaField
        {...bind(form, index, "excerpt")}
        label={text.excerpt}
        hint={text.excerptHint}
        rows={EXCERPT_ROWS}
      />
    </fieldset>
  );
}

/**
 * مراجع النسخة الحالية بترتيب الإحالة (القرار 121): كل مرجع بحقوله، وإضافة ونقل وحذف بأزرار إرسال
 * حقيقية. الحفظ نسخة جديدة، وما لم يتغير من مرجع يبقى محققًا.
 */
export function BlogReferencesForm({
  action,
  values,
  verified,
  canEdit,
  dictionary,
}: {
  readonly action: FieldFormAction;
  readonly values: FormValues;
  readonly verified: readonly boolean[];
  readonly canEdit: boolean;
  readonly dictionary: AdminDictionary;
}) {
  const text = dictionary.blog.references;
  const form = useFieldForm(action, values, dictionary.errors);
  const count = Number(form.value(REFERENCE_COUNT));
  const indexes = Array.from({ length: Number.isInteger(count) ? count : 0 }, (_, index) => index);
  const pristine = form.state.stamp === 0;
  return (
    <form
      action={form.formAction}
      className={formStyles.form}
      noValidate
      data-testid="blog-references"
    >
      <FormTop form={form} />
      {["id", "lockToken", "structure"].map((name) => (
        <input key={name} type="hidden" name={name} value={form.value(name)} />
      ))}
      <input type="hidden" name={REFERENCE_COUNT} value={String(indexes.length)} />
      <fieldset key={form.state.stamp} className={styles.fieldset} disabled={!canEdit}>
        {indexes.length === 0 ? <p className={styles.note}>{text.empty}</p> : null}
        {indexes.map((index) => (
          <ReferenceCard
            key={index}
            form={form}
            index={index}
            text={text}
            verified={pristine ? verified[index] : undefined}
          />
        ))}
        <div className={styles.addBar}>
          <Op op="add" label={`+ ${text.add}`} form={form} />
        </div>
      </fieldset>
      {canEdit ? (
        <SaveBar unsaved={hasUnsaved(form.state) || form.value("structure") === "1"}>
          <FormButton form={form} intent="save">
            {text.save}
          </FormButton>
        </SaveBar>
      ) : null}
    </form>
  );
}
