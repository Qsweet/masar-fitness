"use client";

import type { TrialGoal, TrialSlot } from "@masar/domain";
import { useRef, useState, type SyntheticEvent } from "react";
import { newEventId, track } from "@/components/tracking/track";
import { buttonClass } from "@/components/ui/button-link";
import { Icon } from "@/components/ui/icon";
import type { Locale } from "@/i18n/locales";
import { visibleName } from "@/lib/visible-name";
import { requestTrialPassAction } from "@/server/leads/actions";
import styles from "./free-trial.module.css";
import { TrialChoiceFields, TrialContactFields, TrialCopy } from "./trial-fields";
import { TRIAL_GOAL_ORDER as TRIAL_GOALS } from "./trial-options";
import { TrialOutcomeView, type SavedPass, type TrialOutcomeLabels } from "./trial-outcome";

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

/** ما يعرضه النموذج بعد الإرسال. `mobile`: الخادم رفض الجوال، فخطأ بجانب الحقل. */
type Shown = SavedPass | { readonly status: "expired" | "unsaved" };
type Outcome = Shown | { readonly status: "mobile" };

function isShown(outcome: Outcome | null): outcome is Shown {
  return outcome !== null && outcome.status !== "mobile";
}

/**
 * يطلب التذكرة من الخادم، وهو يتحقق ويحفظ قبل أن يرجع رمزًا (القرار 162). ما لم يُحفظ (رفض، عطل، انقطاع)
 * لا رمز له: الاستقبال لا يجد ما لم يُكتب، فالزائر يكمل عبر واتساب.
 */
async function requestPass(lead: {
  readonly name: string;
  readonly mobile: string;
  readonly goal: TrialGoal;
  readonly slot: TrialSlot;
  readonly locale: Locale;
}): Promise<Outcome> {
  try {
    const result = await requestTrialPassAction(lead);
    if (result.ok) {
      return result;
    }
    return { status: result.reason === "mobile" ? "mobile" : "unsaved" };
  } catch {
    return { status: "unsaved" };
  }
}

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

type Lead = Parameters<typeof requestPass>[0];

/** حال الطلب: إرسال ثانٍ أثناء الأول لا يصل الخادم (المرجع يسبق إعادة الرسم التي تعطّل الزر). */
function usePassRequest() {
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [pending, setPending] = useState(false);
  const submitting = useRef(false);
  const submit = async (lead: Lead) => {
    if (submitting.current) {
      return;
    }
    submitting.current = true;
    setPending(true);
    setOutcome(null);
    const result = await requestPass(lead);
    // تذكرة جديدة وحدها: إعادة عرض تذكرة قائمة ليست طلبًا ثانيًا. لا شيء مما كُتب يُرسل
    if (result.status === "issued") {
      track("generate_lead", { eventId: newEventId() });
    }
    setOutcome(result);
    submitting.current = false;
    setPending(false);
  };
  return { outcome, pending, submit };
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

  if (isShown(outcome)) {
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
