"use client";

import { REVIEW_CHECKLIST, REVIEW_DECISIONS } from "@masar/domain";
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
import { CheckboxField, FieldGroup, TextAreaField } from "../ui/fields";
import { uiStyles } from "../ui/kit";
import { SettingsSection } from "../ui/section";

const NOTES_ROWS = 4;

/**
 * قرار المراجع (القرار 122): بنود القائمة الثلاثة، والقرار، والملاحظات. الموافقة تلزمها البنود كلها وطلب
 * التعديل سبب مكتوب؛ الخادم يتحقق، وما كُتب يعود عند الرفض. القرار على النسخة المعروضة (`versionId`).
 */
type Text = AdminDictionary["blog"]["review"];

function Checklist({ form, text }: { readonly form: FieldForm; readonly text: Text }) {
  return (
    <FieldGroup legend={text.checklistTitle} legendHidden error={form.errorOf("checks")}>
      {REVIEW_CHECKLIST.map((check) => (
        <CheckboxField
          key={`${String(form.state.stamp)}-${check}`}
          id={`review-${check}`}
          name="checks"
          value={check}
          defaultChecked={form.value("checks").split(",").includes(check)}
          label={text.checks[check]}
        />
      ))}
    </FieldGroup>
  );
}

function Decision({ form, text }: { readonly form: FieldForm; readonly text: Text }) {
  return (
    <FieldGroup legend={text.decisionTitle} error={form.errorOf("decision")}>
      {REVIEW_DECISIONS.map((decision) => (
        <label key={`${String(form.state.stamp)}-${decision}`} className={uiStyles.checkbox}>
          <input
            type="radio"
            name="decision"
            value={decision}
            defaultChecked={form.value("decision") === decision}
          />
          <span>{text.decisions[decision]}</span>
        </label>
      ))}
    </FieldGroup>
  );
}

export function ReviewDecisionForm({
  action,
  articleId,
  versionId,
  dictionary,
}: {
  readonly action: FieldFormAction;
  readonly articleId: string;
  readonly versionId: string;
  readonly dictionary: AdminDictionary;
}) {
  const text = dictionary.blog.review;
  // بلا قرار مختار مسبقًا: الموافقة فعل صريح من المراجع
  const form = useFieldForm(action, {}, dictionary.errors);
  return (
    <form action={form.formAction} className={formStyles.form} noValidate data-testid="review-form">
      <FormTop form={form} />
      <input type="hidden" name="id" value={articleId} />
      <input type="hidden" name="versionId" value={versionId} />
      <SettingsSection title={text.checklistTitle} description={text.lead}>
        <Checklist form={form} text={text} />
        <Decision form={form} text={text} />
        <TextAreaField
          key={form.state.stamp}
          id="review-notes"
          name="notes"
          label={text.notes}
          hint={text.notesHint}
          defaultValue={form.value("notes")}
          error={form.errorOf("notes")}
          rows={NOTES_ROWS}
        />
      </SettingsSection>
      <FormFooter form={form}>
        <FormButton form={form} intent="save">
          {text.submit}
        </FormButton>
      </FormFooter>
    </form>
  );
}
