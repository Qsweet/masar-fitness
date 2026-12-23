"use client";

import type { ReactNode } from "react";
import { RECOMMENDATION_KINDS } from "@/content/blog/recommendation";
import type { AdminDictionary } from "@/i18n/admin";
import { fill } from "@/i18n/fill";
import { cx } from "@/lib/cx";
import {
  BLOCK_COUNT,
  blockName,
  EDITOR_KINDS,
  isEditorKind,
  type BlockField,
  type EditorKind,
} from "@/server/admin/blog/block-names";
import type { AssetOption } from "../slider/types";
import type { FieldForm } from "../ui/field-form";
import { SelectField, TextAreaField, TextField } from "../ui/fields";
import { buttonClass } from "../ui/kit";
import styles from "./blog.module.css";

type Text = AdminDictionary["blog"]["editor"];

interface BlockProps {
  readonly form: FieldForm;
  readonly index: number;
  readonly kind: EditorKind;
  readonly text: Text;
  readonly assets: readonly AssetOption[];
  readonly lang: "ar" | "en";
}

function bind(form: FieldForm, index: number, field: BlockField) {
  const name = blockName(index, field);
  return {
    id: `block-${String(index)}-${field}`,
    name,
    defaultValue: form.value(name),
    error: field === "text" || field === "extra" ? form.errorOf(name) : undefined,
  };
}

/** ارتفاع مربعات النص بالأسطر: قصير للاقتباس والجواب، وطويل للفقرة والجدول. */
const ROWS = { short: 3, normal: 4, long: 5 } as const;

/** حقل نص الكتلة: سطر واحد أو مربع بأسطره، بلغة النسخة واتجاهها. */
function Field({
  props,
  field,
  label,
  rows,
  hint,
}: {
  readonly props: BlockProps;
  readonly field: BlockField;
  readonly label: string;
  readonly rows?: number;
  readonly hint?: string;
}) {
  const { form, index, lang } = props;
  const shared = {
    ...bind(form, index, field),
    label,
    hint,
    lang,
    dir: lang === "ar" ? "rtl" : "ltr",
  };
  return rows === undefined ? <TextField {...shared} /> : <TextAreaField {...shared} rows={rows} />;
}

function ImageFields(props: BlockProps) {
  const f = props.text.fields;
  return (
    <>
      <SelectField
        {...bind(props.form, props.index, "extra")}
        label={f.image}
        options={[
          { value: "", label: f.imageNone },
          ...props.assets.map((asset) => ({ value: asset.id, label: asset.name })),
        ]}
      />
      <Field props={props} field="text" label={f.alt} />
      <Field props={props} field="extra2" label={f.caption} />
    </>
  );
}

function RecommendationFields(props: BlockProps) {
  const f = props.text.fields;
  return (
    <>
      <SelectField
        {...bind(props.form, props.index, "text")}
        label={f.recommendation}
        hint={f.recommendationHint}
        options={RECOMMENDATION_KINDS.map((kind) => ({ value: kind, label: f.targets[kind] }))}
      />
      <TextField
        {...bind(props.form, props.index, "extra")}
        label={f.recommendationPlan}
        hint={f.recommendationPlanHint}
        dir="ltr"
      />
    </>
  );
}

/** حقول كل نوع: النص الرئيسي، ثم الحقل الثاني والثالث بحسب النوع. */
const FIELDS: Readonly<Record<EditorKind, (props: BlockProps) => ReactNode>> = {
  heading: (props) => (
    <>
      <Field props={props} field="text" label={props.text.fields.heading} />
      <TextField
        {...bind(props.form, props.index, "extra")}
        label={props.text.fields.anchor}
        hint={props.text.fields.anchorHint}
        dir="ltr"
      />
    </>
  ),
  paragraph: (props) => (
    <Field props={props} field="text" label={props.text.fields.paragraph} rows={ROWS.long} />
  ),
  list: (props) => (
    <Field props={props} field="text" label={props.text.fields.items} rows={ROWS.normal} />
  ),
  steps: (props) => (
    <Field props={props} field="text" label={props.text.fields.items} rows={ROWS.normal} />
  ),
  quote: (props) => (
    <>
      <Field props={props} field="text" label={props.text.fields.quote} rows={ROWS.short} />
      <Field props={props} field="extra" label={props.text.fields.cite} />
    </>
  ),
  faq: (props) => (
    <>
      <Field props={props} field="text" label={props.text.fields.question} />
      <Field props={props} field="extra" label={props.text.fields.answer} rows={ROWS.short} />
    </>
  ),
  image: (props) => <ImageFields {...props} />,
  note: (props) => (
    <>
      <Field props={props} field="extra" label={props.text.fields.noteTitle} />
      <Field props={props} field="text" label={props.text.fields.noteText} rows={ROWS.short} />
    </>
  ),
  table: (props) => (
    <>
      <Field props={props} field="extra" label={props.text.fields.tableCaption} />
      <Field props={props} field="text" label={props.text.fields.tableRows} rows={ROWS.long} />
    </>
  ),
  recommendation: (props) => <RecommendationFields {...props} />,
};

function BlockFields(props: BlockProps) {
  return FIELDS[props.kind](props);
}

function Tool({ op, label, disabled }: { op: string; label: string; disabled: boolean }) {
  return (
    <button
      type="submit"
      name="op"
      value={op}
      formNoValidate
      disabled={disabled}
      className={buttonClass({ variant: "ghost", size: "small" })}
    >
      {label}
    </button>
  );
}

function BlockCard(props: BlockProps & { readonly last: boolean; readonly canEdit: boolean }) {
  const { index, kind, text, last, canEdit, form } = props;
  const label = fill(text.blockLabel, { kind: text.kinds[kind], n: String(index + 1) });
  return (
    <fieldset
      className={cx(styles.block, kind === "heading" && styles.heading)}
      data-testid="blog-block"
    >
      <legend className="sr-only">{label}</legend>
      <input type="hidden" name={blockName(index, "kind")} value={kind} />
      <div className={styles.blockHead}>
        <span className={styles.blockKind} aria-hidden="true">
          {label}
        </span>
        {canEdit ? (
          <span className={styles.blockTools}>
            <Tool
              op={`up:${String(index)}`}
              label={text.moveUp}
              disabled={index === 0 || form.pending}
            />
            <Tool
              op={`down:${String(index)}`}
              label={text.moveDown}
              disabled={last || form.pending}
            />
            <Tool op={`remove:${String(index)}`} label={text.remove} disabled={form.pending} />
          </span>
        ) : null}
      </div>
      <BlockFields {...props} />
    </fieldset>
  );
}

/**
 * كتل المحتوى بترتيبها: كل كتلة `fieldset` بحقول نوعها، وأزرار نقلها وحذفها وإضافة كتلة أزرار إرسال حقيقية
 * (`op`) يعيد الخادم بعدها رسم النموذج بالترتيب الجديد، فتعمل بلا JavaScript ولا تُحفظ نسخة بها.
 */
export function EditorBlocks({
  form,
  text,
  assets,
  lang,
  canEdit,
}: {
  readonly form: FieldForm;
  readonly text: Text;
  readonly assets: readonly AssetOption[];
  readonly lang: "ar" | "en";
  readonly canEdit: boolean;
}) {
  const count = Number(form.value(BLOCK_COUNT));
  const kinds = Array.from({ length: Number.isInteger(count) ? count : 0 }, (_, index) =>
    form.value(blockName(index, "kind")),
  );
  return (
    <div className={styles.blocks}>
      <input type="hidden" name={BLOCK_COUNT} value={String(kinds.length)} />
      {form.errorOf(BLOCK_COUNT) === undefined ? null : (
        <p className={styles.note} role="alert">
          {form.errorOf(BLOCK_COUNT)}
        </p>
      )}
      <p className={styles.note}>{fill(text.blockCount, { count: String(kinds.length) })}</p>
      {kinds.map((kind, index) =>
        isEditorKind(kind) ? (
          <BlockCard
            key={`${String(form.state.stamp)}-${String(index)}`}
            form={form}
            index={index}
            kind={kind}
            text={text}
            assets={assets}
            lang={lang}
            last={index === kinds.length - 1}
            canEdit={canEdit}
          />
        ) : null,
      )}
      {canEdit ? (
        <div className={styles.addBar} role="group" aria-label={text.addLabel}>
          {EDITOR_KINDS.map((kind) => (
            <Tool
              key={kind}
              op={`add:${kind}`}
              label={`+ ${text.kinds[kind]}`}
              disabled={form.pending}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}
