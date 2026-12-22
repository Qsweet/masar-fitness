"use client";

import { useState, useTransition, type SyntheticEvent } from "react";
import {
  signInPartnerAction,
  signOutPartnerAction,
  type PartnerPortalLiveData,
} from "@/server/partner/actions";
import styles from "./partner-portal.module.css";

function SignedInBanner({
  isArabic,
  partnerName,
  pending,
  onLogout,
}: {
  readonly isArabic: boolean;
  readonly partnerName: string;
  readonly pending: boolean;
  readonly onLogout: () => void;
}) {
  return (
    <div className={styles.authBar}>
      <div>
        <strong>
          {isArabic ? `متصل كشريك معتمد: ${partnerName}` : `Signed in as ${partnerName}`}
        </strong>
        <p className={styles.panelLead}>
          {isArabic
            ? "مؤشرات مبيعاتك وتحقق الكاشير مربوطان مباشرةً بقاعدة البيانات الحية."
            : "Your GMV metrics and cashier verification are connected live to the database."}
        </p>
      </div>
      <button type="button" className={styles.signOutBtn} disabled={pending} onClick={onLogout}>
        {isArabic ? "تسجيل الخروج" : "Sign Out"}
      </button>
    </div>
  );
}

function PartnerLoginFields({
  isArabic,
  slug,
  pin,
  pending,
  onSlug,
  onPin,
}: {
  readonly isArabic: boolean;
  readonly slug: string;
  readonly pin: string;
  readonly pending: boolean;
  readonly onSlug: (v: string) => void;
  readonly onPin: (v: string) => void;
}) {
  const submitLabel = pending ? "..." : isArabic ? "دخول الشريك" : "Sign In";
  return (
    <div className={styles.authInputs}>
      <input
        type="text"
        dir="ltr"
        required
        placeholder="slug"
        value={slug}
        onChange={(e) => {
          onSlug(e.target.value);
        }}
        className={styles.input}
        aria-label={isArabic ? "معرّف الشريك" : "Partner slug"}
      />
      <input
        type="password"
        dir="ltr"
        required
        placeholder="PIN"
        value={pin}
        onChange={(e) => {
          onPin(e.target.value);
        }}
        className={styles.input}
        aria-label={isArabic ? "رمز الدخول PIN" : "Partner PIN"}
      />
      <button type="submit" disabled={pending} className={styles.submitBtn}>
        {submitLabel}
      </button>
    </div>
  );
}

/** حالة دخول الشريك ومعالجاها، بترتيب الخطافات نفسه؛ فُصلت عن العرض لحد طول الدالة. */
function usePartnerAuth({
  isArabic,
  onSignedIn,
  onSignedOut,
}: {
  readonly isArabic: boolean;
  readonly onSignedIn: (data: PartnerPortalLiveData) => void;
  readonly onSignedOut: () => void;
}) {
  const [slug, setSlug] = useState("");
  const [pin, setPin] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function handleLogin(event: SyntheticEvent<HTMLFormElement>): void {
    event.preventDefault();
    startTransition(async () => {
      const res = await signInPartnerAction(slug, pin, isArabic);
      setMsg(res.message);
      if (res.ok && res.data !== null) {
        setPin("");
        onSignedIn(res.data);
      }
    });
  }

  function handleLogout(): void {
    startTransition(async () => {
      await signOutPartnerAction();
      setMsg(null);
      onSignedOut();
    });
  }

  return { slug, setSlug, pin, setPin, msg, pending, handleLogin, handleLogout };
}

export function PartnerAuthBar({
  isArabic,
  livePartnerName,
  onSignedIn,
  onSignedOut,
}: {
  readonly isArabic: boolean;
  readonly livePartnerName: string | null;
  readonly onSignedIn: (data: PartnerPortalLiveData) => void;
  readonly onSignedOut: () => void;
}) {
  const { slug, setSlug, pin, setPin, msg, pending, handleLogin, handleLogout } = usePartnerAuth({
    isArabic,
    onSignedIn,
    onSignedOut,
  });

  if (livePartnerName !== null) {
    return (
      <SignedInBanner
        isArabic={isArabic}
        partnerName={livePartnerName}
        pending={pending}
        onLogout={handleLogout}
      />
    );
  }

  return (
    <form className={styles.authBar} onSubmit={handleLogin}>
      <div className={styles.authIntro}>
        <strong>
          {isArabic ? "دخول الشركاء المعتمدين (Live DB)" : "Partner Sign-In (Live DB)"}
        </strong>
        <p className={styles.panelLead}>
          {isArabic
            ? "أدخل معرّف الشريك (slug) ورمز PIN لعرض مبيعاتك الحقيقية، أو جرّب شاشة الكاشير بالأسفل."
            : "Enter your partner slug and PIN for live GMV, or test the cashier screen below."}
        </p>
      </div>
      <PartnerLoginFields
        isArabic={isArabic}
        slug={slug}
        pin={pin}
        pending={pending}
        onSlug={setSlug}
        onPin={setPin}
      />
      {msg === null ? null : (
        <p className={styles.statusMsg} role="status">
          {msg}
        </p>
      )}
    </form>
  );
}
