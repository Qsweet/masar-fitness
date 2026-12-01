"use client";

import { parseSaudiMobile } from "@masar/domain";
import { useState, useTransition, type SyntheticEvent } from "react";
import { buttonClass } from "@/components/ui/button-link";
import { Icon } from "@/components/ui/icon";
import type { Dictionary } from "@/i18n/dictionaries";
import type { Locale } from "@/i18n/locales";
import { lookupMemberAction } from "@/server/account/actions";
import type { MemberSnapshot } from "@/server/account/lookup";
import styles from "./member-portal.module.css";

interface LoginGateProps {
  readonly locale: Locale;
  readonly copy: Dictionary["memberPortal"];
  readonly demoPhone: string;
  readonly onSignedIn: (snapshot: MemberSnapshot) => void;
}

function PhoneField({
  label,
  placeholder,
  value,
  onChange,
}: {
  readonly label: string;
  readonly placeholder: string;
  readonly value: string;
  readonly onChange: (next: string) => void;
}) {
  return (
    <label className={styles.field}>
      <span className={styles.membershipLabel}>{label}</span>
      <input
        type="tel"
        dir="ltr"
        value={value}
        placeholder={placeholder}
        onChange={(e) => {
          onChange(e.target.value);
        }}
        className={styles.input}
      />
    </label>
  );
}

/** بوابة دخول المشترك برقم الجوال السعودي مع زر دخول فوري للحساب التجريبي. */
export function LoginGate({ locale, copy, demoPhone, onSignedIn }: LoginGateProps) {
  const [phone, setPhone] = useState(demoPhone);
  const [error, setError] = useState(false);
  const [pending, startTransition] = useTransition();

  function runLookup(targetPhone: string) {
    const parsed = parseSaudiMobile(targetPhone);
    if (!parsed.ok) {
      setError(true);
      return;
    }
    setError(false);
    startTransition(async () => {
      const result = await lookupMemberAction(parsed.value, locale);
      if (result.ok && result.snapshot !== null) {
        onSignedIn(result.snapshot);
      } else {
        setError(true);
      }
    });
  }

  function handleSubmit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    runLookup(phone);
  }

  return (
    <div className={styles.loginBox}>
      <h2 className={styles.panelTitle}>{copy.loginTitle}</h2>
      <p className={styles.panelLead}>{copy.loginLead}</p>
      <form className={styles.main} onSubmit={handleSubmit}>
        <PhoneField
          label={copy.mobileLabel}
          placeholder={copy.mobilePlaceholder}
          value={phone}
          onChange={(next) => {
            setPhone(next);
            setError(false);
          }}
        />
        {error ? <p className={styles.error}>{copy.mobileInvalid}</p> : null}
        <button type="submit" disabled={pending} className={buttonClass("primary", true)}>
          {copy.loginAction}
          <Icon name="arrow" />
        </button>
      </form>
      <button
        type="button"
        disabled={pending}
        className={buttonClass("outline", true)}
        onClick={() => {
          runLookup(demoPhone);
        }}
      >
        {copy.previewAction} ({demoPhone})
      </button>
    </div>
  );
}
