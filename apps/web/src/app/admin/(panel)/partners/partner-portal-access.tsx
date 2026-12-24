"use client";

import { PARTNER_PIN_MAX_LENGTH, PARTNER_PIN_MIN_LENGTH } from "@masar/domain";
import { useState, useTransition, type SyntheticEvent } from "react";
import {
  setPartnerPinAction,
  unlockPartnerSignInAction,
  type PartnerActionFeedback,
} from "@/server/admin/actions/partners";
import { FeedbackBanner } from "./feedback-banner";
import styles from "./partner-admin.module.css";

/** رمز جديد للشريك، وفك قفله حين يبلغ حد المحاولات. */
export function PartnerPortalAccess({
  partnerId,
  locked,
}: {
  readonly partnerId: string;
  readonly locked: boolean;
}) {
  const [feedback, setFeedback] = useState<PartnerActionFeedback | null>(null);
  const [pending, startTransition] = useTransition();

  function onSubmit(event: SyntheticEvent<HTMLFormElement>): void {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    startTransition(async () => {
      const res = await setPartnerPinAction(data);
      setFeedback(res);
      if (res.ok) form.reset();
    });
  }

  return (
    <>
      {locked ? (
        <form action={unlockPartnerSignInAction} className={styles.partnerHead}>
          <input type="hidden" name="partnerId" value={partnerId} />
          <span className={styles.badgePaused}>الدخول مقفل: محاولات خاطئة كثيرة</span>
          <button type="submit" className={styles.ghostBtn}>
            فك القفل
          </button>
        </form>
      ) : null}
      <form onSubmit={onSubmit} className={styles.partnerHead}>
        <input type="hidden" name="partnerId" value={partnerId} />
        <label className={styles.field}>
          <span>رمز بوابة جديد ({PARTNER_PIN_MIN_LENGTH} خانات على الأقل)</span>
          <input
            name="portalPin"
            dir="ltr"
            required
            minLength={PARTNER_PIN_MIN_LENGTH}
            maxLength={PARTNER_PIN_MAX_LENGTH}
            autoComplete="off"
            className={styles.input}
          />
        </label>
        <button type="submit" disabled={pending} className={styles.ghostBtn}>
          {pending ? "جارٍ الحفظ..." : "تغيير الرمز"}
        </button>
      </form>
      <FeedbackBanner feedback={feedback} />
    </>
  );
}
