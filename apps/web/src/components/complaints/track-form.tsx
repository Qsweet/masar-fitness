"use client";

import { useActionState } from "react";
import { FocusOnMount } from "@/components/services/focus-on-mount";
import { buttonClass } from "@/components/ui/button-link";
import { COMPLAINT_LIMITS_TEXT as MAX } from "@/config/complaints";
import { formatDate } from "@/i18n/dates";
import type { Dictionary } from "@/i18n/dictionaries";
import type { Locale } from "@/i18n/locales";
import { cx } from "@/lib/cx";
import { trackComplaintAction } from "@/server/complaints/actions";
import {
  EMPTY_TRACK_STATE,
  TRACK_FIELDS,
  type ComplaintProgressView,
  type TrackField,
} from "@/server/complaints/form-state";
import fields from "../checkout/fields.module.css";
import styles from "./complaints.module.css";
import { ErrorList } from "./error-list";
import { ComplaintFieldBox, fieldProps } from "./field";

interface TrackFormProps {
  readonly locale: Locale;
  readonly copy: Dictionary["complaints"];
  readonly whatsappHref: string;
}

function Progress({
  progress,
  locale,
  copy,
}: Pick<TrackFormProps, "locale" | "copy"> & { readonly progress: ComplaintProgressView }) {
  const { track } = copy;
  const facts = [
    [track.status, copy.statuses[progress.status]],
    [track.sentOn, formatDate(progress.sentOn, locale)],
    [track.updatedOn, formatDate(progress.updatedOn, locale)],
  ] as const;
  return (
    <FocusOnMount role="status" testId="complaint-progress" className={fields.panel}>
      <h2 className={fields.title}>{track.resultTitle}</h2>
      <dl className={styles.facts}>
        {facts.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </FocusOnMount>
  );
}

/** متابعة الحالة بالرقم المرجعي والجوال (القرار 185): الجواب في الصفحة نفسها، والقيمتان خارج عنوانها. */
export function TrackForm({ locale, copy, whatsappHref }: TrackFormProps) {
  const [state, action, pending] = useActionState(trackComplaintAction, EMPTY_TRACK_STATE);
  const { track } = copy;
  const textOf = (field: TrackField, hint?: string) => {
    const code = state.errors[field];
    return { field, hint, error: code === undefined ? undefined : copy.errors[code] };
  };
  const reference = textOf("reference", track.referenceHint);
  const mobile = textOf("mobile");
  return (
    <>
      {state.progress === null ? null : (
        <Progress progress={state.progress} locale={locale} copy={copy} />
      )}
      <form action={action} className={fields.panel} noValidate data-testid="complaint-track">
        <ErrorList
          state={state}
          order={TRACK_FIELDS}
          title={track.errorSummary}
          copy={copy}
          whatsappHref={whatsappHref}
        />
        <ComplaintFieldBox {...reference} label={track.reference}>
          <input
            {...fieldProps(reference)}
            dir="ltr"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            defaultValue={state.values.reference}
            maxLength={MAX.reference}
            required
          />
        </ComplaintFieldBox>
        <ComplaintFieldBox {...mobile} label={track.mobile}>
          <input
            {...fieldProps(mobile)}
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            dir="ltr"
            defaultValue={state.values.mobile}
            maxLength={MAX.mobile}
            required
          />
        </ComplaintFieldBox>
        <button
          type="submit"
          disabled={pending}
          className={cx(buttonClass("primary", true), fields.button)}
        >
          {pending ? track.pending : track.submit}
        </button>
      </form>
    </>
  );
}
