"use client";

import { parseSaudiMobile } from "@masar/domain";
import { useState, useTransition, type SyntheticEvent } from "react";
import { buttonClass } from "@/components/ui/button-link";
import { Icon } from "@/components/ui/icon";
import type { Dictionary } from "@/i18n/dictionaries";
import type { Locale } from "@/i18n/locales";
import {
  lookupMemberAction,
  requestMemberOtpAction,
  verifyMemberOtpAction,
} from "@/server/account/actions";
import type { MemberSnapshot } from "@/server/account/lookup";
import styles from "./member-portal.module.css";

interface LoginGateProps {
  readonly locale: Locale;
  readonly copy: Dictionary["memberPortal"];
  readonly demoPhone: string;
  readonly isProduction: boolean;
  readonly onSignedIn: (snapshot: MemberSnapshot) => void;
}

const OTP_MAX_LEN = 6;

function InputField({
  label,
  type,
  placeholder,
  value,
  maxLength,
  inputMode,
  autoComplete,
  onChange,
}: {
  readonly label: string;
  readonly type: "tel" | "text";
  readonly placeholder: string;
  readonly value: string;
  readonly maxLength?: number;
  readonly inputMode?: "tel" | "numeric";
  readonly autoComplete?: string;
  readonly onChange: (next: string) => void;
}) {
  return (
    <label className={styles.field}>
      <span className={styles.membershipLabel}>{label}</span>
      <input
        type={type}
        dir="ltr"
        value={value}
        placeholder={placeholder}
        maxLength={maxLength}
        inputMode={inputMode}
        autoComplete={autoComplete}
        onChange={(e) => {
          onChange(e.target.value);
        }}
        className={styles.input}
      />
    </label>
  );
}

function OtpStepForm({
  locale,
  code,
  notice,
  previewCode,
  pending,
  onCodeChange,
  onSubmit,
  onBack,
}: {
  readonly locale: Locale;
  readonly code: string;
  readonly notice: string | null;
  readonly previewCode: string | null;
  readonly pending: boolean;
  readonly onCodeChange: (next: string) => void;
  readonly onSubmit: (event: SyntheticEvent<HTMLFormElement>) => void;
  readonly onBack: () => void;
}) {
  const isArabic = locale === "ar";
  return (
    <form className={styles.main} onSubmit={onSubmit}>
      {notice === null ? null : <p className={styles.panelLead}>{notice}</p>}
      {previewCode === null ? null : (
        <p className={styles.datesRow} dir="ltr">
          {isArabic ? `رمز المعاينة: ${previewCode}` : `Preview OTP: ${previewCode}`}
        </p>
      )}
      <InputField
        label={isArabic ? "رمز التحقق (6 أرقام)" : "Verification Code (6 digits)"}
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={OTP_MAX_LEN}
        placeholder="123456"
        value={code}
        onChange={onCodeChange}
      />
      <button type="submit" disabled={pending} className={buttonClass("primary", true)}>
        {isArabic ? "تأكيد الدخول" : "Verify & Sign In"}
        <Icon name="arrow" />
      </button>
      <button
        type="button"
        disabled={pending}
        className={buttonClass("outline", true)}
        onClick={onBack}
      >
        {isArabic ? "تغيير رقم الجوال" : "Change mobile number"}
      </button>
    </form>
  );
}

function PhoneStepForm({
  locale,
  copy,
  phone,
  pending,
  onPhoneChange,
  onSubmit,
}: {
  readonly locale: Locale;
  readonly copy: Dictionary["memberPortal"];
  readonly phone: string;
  readonly pending: boolean;
  readonly onPhoneChange: (next: string) => void;
  readonly onSubmit: (event: SyntheticEvent<HTMLFormElement>) => void;
}) {
  return (
    <form className={styles.main} onSubmit={onSubmit}>
      <InputField
        label={copy.mobileLabel}
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        placeholder={copy.mobilePlaceholder}
        value={phone}
        onChange={onPhoneChange}
      />
      <button type="submit" disabled={pending} className={buttonClass("primary", true)}>
        {locale === "ar" ? "إرسال رمز التحقق" : "Send Verification Code"}
        <Icon name="arrow" />
      </button>
    </form>
  );
}

/** حالة بوابة الدخول وحدها، بترتيب الخطافات نفسه؛ فُصلت عن المعالِجات لحد طول الدالة. */
function useOtpLoginState(initialPhone: string) {
  const [phone, setPhone] = useState(initialPhone);
  const [step, setStep] = useState<"phone" | "code">("phone");
  const [code, setCode] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [previewCode, setPreviewCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  return {
    phone,
    setPhone,
    step,
    setStep,
    code,
    setCode,
    notice,
    setNotice,
    previewCode,
    setPreviewCode,
    error,
    setError,
    pending,
    startTransition,
  };
}

function useOtpLogin({ locale, copy, demoPhone, isProduction, onSignedIn }: LoginGateProps) {
  const state = useOtpLoginState(isProduction ? "" : demoPhone);
  const { phone, setStep, code, setNotice, setPreviewCode, setError, startTransition } = state;

  function requestOtp(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = parseSaudiMobile(phone);
    if (!parsed.ok) {
      setError(copy.mobileInvalid);
      return;
    }
    setError(null);
    startTransition(async () => {
      const res = await requestMemberOtpAction(parsed.value, locale);
      if (res.ok) {
        setNotice(res.message);
        setPreviewCode(res.previewCode ?? null);
        setStep("code");
      } else {
        setError(res.message);
      }
    });
  }

  function verifyOtp(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      const res = await verifyMemberOtpAction(phone, code, locale);
      if (res.ok && res.snapshot !== null) {
        onSignedIn(res.snapshot);
      } else {
        setError(res.message);
      }
    });
  }

  function previewSignIn() {
    setError(null);
    startTransition(async () => {
      const res = await lookupMemberAction(demoPhone, locale);
      if (res.ok && res.snapshot !== null) {
        onSignedIn(res.snapshot);
      } else {
        setError(copy.mobileInvalid);
      }
    });
  }

  return { ...state, requestOtp, verifyOtp, previewSignIn };
}

/** بوابة دخول المشترك برقم الجوال السعودي عبر رمز تحقق OTP من 6 أرقام. */
export function LoginGate(props: LoginGateProps) {
  const { locale, copy, demoPhone, isProduction } = props;
  const s = useOtpLogin(props);

  return (
    <div className={styles.loginBox}>
      <h2 className={styles.panelTitle}>{copy.loginTitle}</h2>
      <p className={styles.panelLead}>{copy.loginLead}</p>
      {s.error === null ? null : <p className={styles.error}>{s.error}</p>}
      {s.step === "phone" ? (
        <PhoneStepForm
          locale={locale}
          copy={copy}
          phone={s.phone}
          pending={s.pending}
          onPhoneChange={(next) => {
            s.setPhone(next);
            s.setError(null);
          }}
          onSubmit={s.requestOtp}
        />
      ) : (
        <OtpStepForm
          locale={locale}
          code={s.code}
          notice={s.notice}
          previewCode={s.previewCode}
          pending={s.pending}
          onCodeChange={(next) => {
            s.setCode(next);
            s.setError(null);
          }}
          onSubmit={s.verifyOtp}
          onBack={() => {
            s.setStep("phone");
            s.setCode("");
            s.setError(null);
          }}
        />
      )}
      {isProduction ? null : (
        <button
          type="button"
          disabled={s.pending}
          className={buttonClass("outline", true)}
          onClick={s.previewSignIn}
        >
          {copy.previewAction} ({demoPhone})
        </button>
      )}
    </div>
  );
}
