"use client";

import type { TrialGoal, TrialSlot } from "@masar/domain";
import { useState, type SyntheticEvent } from "react";
import { buttonClass } from "@/components/ui/button-link";
import { Icon } from "@/components/ui/icon";
import type { Locale } from "@/i18n/locales";
import { visibleName } from "@/lib/visible-name";
import styles from "./free-trial.module.css";
import { TrialChoiceFields, TrialContactFields, TrialCopy } from "./trial-fields";
import { TRIAL_GOAL_ORDER as TRIAL_GOALS } from "./trial-options";
import { TrialOutcomeView, type TrialOutcomeLabels } from "./trial-outcome";
import { isShownPass, usePassRequest } from "./use-pass-request";

interface FreeTrialFormProps {
  readonly locale: Locale;
  readonly whatsappBaseHref: string;
  /** نص خطأ الجوال من القاموس (نص نموذج الشراء القائم). */
  readonly mobileInvalid: string;
  /** سطر الخصوصية فوق الزر، من القاموس (`contact.trialPrivacy`). */
  readonly privacy: string;
  readonly outcome: TrialOutcomeLabels;
}

/** الوقت المفضّل المختار ابتداءً، كما كان: المساء. */
const DEFAULT_SLOT: TrialSlot = "evening";
const PRIVACY_ID = "trial-privacy";

/** سطر الخصوصية ثم الزر: يُقرأ قبل الإرسال، والزر موصوف به. */
function TrialSubmit({
  privacy,
  cta,
  pending,
}: {
  readonly privacy: string;
  readonly cta: string;
  readonly pending: boolean;
}) {
  return (
    <>
      <p id={PRIVACY_ID} className={styles.privacy}>
        {privacy}
      </p>
      <button
        type="submit"
        className={buttonClass("primary", true)}
        disabled={pending}
        aria-describedby={PRIVACY_ID}
      >
        <Icon name="spark" />
        <span>{cta}</span>
      </button>
    </>
  );
}

export function FreeTrialForm({
  locale,
  whatsappBaseHref,
  mobileInvalid,
  privacy,
  outcome: labels,
}: FreeTrialFormProps) {
  const copy = TrialCopy(locale === "ar");
  const [name, setName] = useState("");
  const [mobile, setMobile] = useState("");
  const [goal, setGoal] = useState<TrialGoal>(TRIAL_GOALS[0]);
  const [slot, setSlot] = useState<TrialSlot>(DEFAULT_SLOT);
  const { outcome, pending, submit } = usePassRequest();

  const handleSubmit = async (ev: SyntheticEvent<HTMLFormElement>) => {
    ev.preventDefault();
    const shown = visibleName(name);
    if (shown === "") {
      // اسم كله محارف لا تُرى: يُفرَّغ الحقل فيقول المتصفح رسالة `required` نفسها
      const form = ev.currentTarget;
      setName("");
      requestAnimationFrame(() => form.reportValidity());
      return;
    }
    await submit({ name: shown, mobile, goal, slot, locale });
  };

  if (isShownPass(outcome)) {
    const visitor = {
      name: visibleName(name),
      mobile,
      goal: copy.goals[goal],
      slot: copy.slots[slot],
    };
    return (
      <TrialOutcomeView
        locale={locale}
        visitor={visitor}
        outcome={outcome}
        labels={labels}
        whatsappBaseHref={whatsappBaseHref}
      />
    );
  }

  return (
    <form onSubmit={(ev) => void handleSubmit(ev)} className={styles.form}>
      <TrialContactFields
        copy={copy}
        name={name}
        mobile={mobile}
        mobileError={outcome === null ? null : mobileInvalid}
        onName={setName}
        onMobile={setMobile}
      />
      <TrialChoiceFields copy={copy} goal={goal} slot={slot} onGoal={setGoal} onSlot={setSlot} />
      <TrialSubmit privacy={privacy} cta={copy.cta} pending={pending} />
    </form>
  );
}
