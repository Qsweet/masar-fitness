"use client";

import { useState, type SyntheticEvent } from "react";
import type { PassLead } from "@/components/trial/use-pass-request";
import { buttonClass } from "@/components/ui/button-link";
import { LEAD_MAX_MOBILE, LEAD_MAX_NAME } from "@/config/leads";
import { visibleName } from "@/lib/visible-name";
import styles from "./check.module.css";
import type { CheckText } from "./check-question";

const PRIVACY_ID = "check-privacy";
const ERROR_ID = "check-mobile-error";
/** اسم فيه محرف غير المسافة: `required` وحدها تقبل مسافات فقط. */
const NAME_PATTERN = ".*\\S.*";

export type Contact = Pick<PassLead, "name" | "mobile">;

interface CheckGateProps {
  readonly text: CheckText["gate"];
  readonly mobileError: string | null;
  readonly pending: boolean;
  readonly onSubmit: (contact: Contact) => void;
}

function MobileField({
  label,
  value,
  error,
  onChange,
}: {
  readonly label: string;
  readonly value: string;
  readonly error: string | null;
  readonly onChange: (value: string) => void;
}) {
  return (
    <label className={styles.field}>
      <span>{label}</span>
      <input
        type="tel"
        name="mobile"
        inputMode="tel"
        autoComplete="tel"
        dir="ltr"
        placeholder="05xxxxxxxx"
        required
        maxLength={LEAD_MAX_MOBILE}
        value={value}
        aria-invalid={error !== null}
        aria-describedby={error === null ? undefined : ERROR_ID}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      />
      {error === null ? null : (
        <span id={ERROR_ID} role="alert" className={styles.error}>
          {error}
        </span>
      )}
    </label>
  );
}

export function CheckGate({ text, mobileError, pending, onSubmit }: CheckGateProps) {
  const [name, setName] = useState("");
  const [mobile, setMobile] = useState("");
  const submit = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    const shown = visibleName(name);
    if (shown === "") {
      setName("");
      return;
    }
    onSubmit({ name: shown, mobile });
  };
  return (
    <form className={styles.gate} onSubmit={submit} data-testid="check-gate">
      <div className={styles.prize}>
        <h2>
          <span>{text.congrats}</span> {text.title}
        </h2>
        <p>{text.lead}</p>
      </div>
      <div className={styles.fields}>
        <label className={styles.field}>
          <span>{text.name}</span>
          <input
            name="name"
            autoComplete="name"
            required
            pattern={NAME_PATTERN}
            maxLength={LEAD_MAX_NAME}
            value={name}
            onChange={(event) => {
              setName(event.target.value);
            }}
          />
        </label>
        <MobileField label={text.mobile} value={mobile} error={mobileError} onChange={setMobile} />
      </div>
      <p id={PRIVACY_ID} className={styles.note}>
        {text.terms} {text.privacy}
      </p>
      <button
        type="submit"
        className={buttonClass("primary", true)}
        disabled={pending}
        aria-describedby={PRIVACY_ID}
      >
        {pending ? text.pending : text.submit}
      </button>
    </form>
  );
}
