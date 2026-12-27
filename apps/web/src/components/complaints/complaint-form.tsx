"use client";

import Link from "next/link";
import { useActionState } from "react";
import { FocusOnMount } from "@/components/services/focus-on-mount";
import { buttonClass } from "@/components/ui/button-link";
import { COMPLAINT_TRAP_FIELD } from "@/config/complaints";
import type { Dictionary } from "@/i18n/dictionaries";
import type { Locale } from "@/i18n/locales";
import { cx } from "@/lib/cx";
import { submitComplaintAction } from "@/server/complaints/actions";
import { COMPLAINT_FIELDS, type ComplaintValues } from "@/server/complaints/form-state";
import fields from "../checkout/fields.module.css";
import { ComplaintFields } from "./complaint-fields";
import styles from "./complaints.module.css";
import { ErrorList } from "./error-list";

interface ComplaintFormProps {
  readonly locale: Locale;
  readonly copy: Dictionary["complaints"];
  readonly initialValues: ComplaintValues;
  readonly statusHref: string;
  readonly whatsappHref: string;
}

function Received({ reference, ...props }: ComplaintFormProps & { readonly reference: string }) {
  const { done } = props.copy;
  return (
    <FocusOnMount role="status" testId="complaint-received" className={fields.panel}>
      <h2 className={fields.title}>{done.title}</h2>
      <p>
        <span className={fields.hint}>{done.referenceLabel}</span>
        <br />
        <bdi dir="ltr" className={styles.reference} data-testid="complaint-reference">
          {reference}
        </bdi>
      </p>
      <p>{done.keep}</p>
      <p>
        <Link href={props.statusHref} className={buttonClass("outline")}>
          {done.track}
        </Link>
      </p>
    </FocusOnMount>
  );
}

/** حقل خفي عن الناس وقارئ الشاشة ولوحة المفاتيح؛ من يملؤه برنامج آلي (القرار 185). */
function Trap({ label }: { readonly label: string }) {
  return (
    <div className={styles.trap} aria-hidden="true">
      <label>
        {label}
        <input name={COMPLAINT_TRAP_FIELD} tabIndex={-1} autoComplete="off" />
      </label>
    </div>
  );
}

/**
 * نموذج الشكوى (القرار 185): Server Action بنموذج HTML عادي، فيعمل بلا JavaScript. بعد الحفظ يحل الرقم
 * المرجعي محل النموذج في الجواب نفسه، فلا يدخل عنوان الصفحة ولا سجل المتصفح.
 */
export function ComplaintForm(props: ComplaintFormProps) {
  const { copy } = props;
  const [state, action, pending] = useActionState(submitComplaintAction, {
    values: props.initialValues,
    errors: {},
    reference: null,
  });
  if (state.reference !== null) {
    return <Received {...props} reference={state.reference} />;
  }
  return (
    <form action={action} className={fields.panel} noValidate data-testid="complaint-form">
      <ErrorList
        state={state}
        order={COMPLAINT_FIELDS}
        title={copy.form.errorSummary}
        copy={copy}
        whatsappHref={props.whatsappHref}
      />
      <input type="hidden" name="locale" value={props.locale} />
      <Trap label={copy.form.trap} />
      <ComplaintFields state={state} copy={copy} />
      <button
        type="submit"
        disabled={pending}
        className={cx(buttonClass("primary", true), fields.button)}
      >
        {pending ? copy.form.pending : copy.form.submit}
      </button>
    </form>
  );
}
