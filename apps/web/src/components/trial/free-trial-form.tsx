"use client";

import type { TrialGoal, TrialSlot } from "@masar/domain";
import { useState, type SyntheticEvent } from "react";
import { buttonClass } from "@/components/ui/button-link";
import { Icon } from "@/components/ui/icon";
import { LEAD_MAX_MOBILE, LEAD_MAX_NAME } from "@/config/leads";
import type { Locale } from "@/i18n/locales";
import { requestTrialPassAction } from "@/server/leads/actions";
import styles from "./free-trial.module.css";
import {
  offlinePassCode,
  TRIAL_GOAL_LABELS,
  TRIAL_GOAL_ORDER as TRIAL_GOALS,
  TRIAL_SLOT_LABELS,
  TRIAL_SLOT_ORDER as TRIAL_SLOTS,
} from "./trial-options";

interface FreeTrialFormProps {
  readonly locale: Locale;
  readonly whatsappBaseHref: string;
  /** نص خطأ الجوال من القاموس (نص نموذج الشراء القائم). */
  readonly mobileInvalid: string;
  /** سطر الخصوصية تحت الزر، من القاموس (`contact.trialPrivacy`). */
  readonly privacy: string;
}

/** الوقت المفضّل المختار ابتداءً، كما كان: المساء. */
const DEFAULT_SLOT: TrialSlot = "evening";
const MOBILE_ERROR_ID = "trial-mobile-error";
/** اسم فيه محرف غير المسافة: `required` وحدها تقبل مسافات فقط. رسالة المتصفح نفسها. */
const NAME_PATTERN = ".*\\S.*";

function IssuedPassView({
  isAr,
  name,
  mobile,
  goal,
  slot,
  issuedCode,
  whatsappBaseHref,
}: {
  readonly isAr: boolean;
  readonly name: string;
  readonly mobile: string;
  readonly goal: string;
  readonly slot: string;
  readonly issuedCode: string;
  readonly whatsappBaseHref: string;
}) {
  const msg = isAr
    ? `مرحباً مسار الأبطال، حجزت تذكرة تجربة مجانية (${issuedCode}) — الاسم: ${name}، الجوال: ${mobile}، الهدف: ${goal}، الوقت المفضّل: ${slot}`
    : `Hello Masar Fitness, I booked a Free Day Pass (${issuedCode}) — Name: ${name}, Mobile: ${mobile}, Goal: ${goal}, Time: ${slot}`;
  const confirmUrl = new URL(whatsappBaseHref);
  confirmUrl.searchParams.set("text", msg);
  const confirmHref = confirmUrl.toString();
  return (
    <div className={styles.passCard} role="status" aria-live="polite">
      <strong>
        {isAr
          ? `أهلاً بك يا ${name} — تذكرتك المجانية جاهزة!`
          : `Welcome ${name} — Your Free Pass is ready!`}
      </strong>
      <span className={styles.passCode} dir="ltr">
        {issuedCode}
      </span>
      <p>
        {isAr
          ? `أبرز هذا الرمز عند الاستقبال أو أكّد موعدك الآن عبر واتساب (${slot}).`
          : `Show this code at reception or confirm your visit via WhatsApp (${slot}).`}
      </p>
      <div className={styles.actions}>
        <a
          href={confirmHref}
          target="_blank"
          rel="noreferrer"
          className={buttonClass("primary", true)}
        >
          {isAr ? "تأكيد الموعد عبر واتساب ←" : "Confirm Visit on WhatsApp →"}
        </a>
      </div>
    </div>
  );
}

function TrialCopy(isAr: boolean) {
  return {
    name: isAr ? "الاسم الكامل" : "Full Name",
    namePh: isAr ? "مثال: خالد العتيبي" : "e.g. Khalid Al-Otaibi",
    mobile: isAr ? "رقم الجوال (السعودية)" : "Mobile Number (KSA)",
    goal: isAr ? "هدفك الأساسي" : "Primary Goal",
    goals: TRIAL_GOAL_LABELS[isAr ? "ar" : "en"],
    slot: isAr ? "الوقت المفضّل للزيارة" : "Preferred Visit Time",
    slots: TRIAL_SLOT_LABELS[isAr ? "ar" : "en"],
    cta: isAr ? "احجز تذكرة التجربة المجانية الآن ←" : "Claim Free Day Pass Now →",
  };
}

type TrialCopyText = ReturnType<typeof TrialCopy>;

/** حقلا الاسم والجوال؛ فُصلا عن النموذج ليبقى ضمن حد طول الدالة، والناتج نفسه. */
function TrialContactFields({
  copy,
  name,
  mobile,
  mobileError,
  onName,
  onMobile,
}: {
  readonly copy: TrialCopyText;
  readonly name: string;
  readonly mobile: string;
  /** خطأ الجوال بعد الإرسال، أو null. */
  readonly mobileError: string | null;
  readonly onName: (next: string) => void;
  readonly onMobile: (next: string) => void;
}) {
  return (
    <>
      <label className={styles.field}>
        <span>{copy.name}</span>
        <input
          className={styles.input}
          value={name}
          onChange={(e) => {
            onName(e.target.value);
          }}
          placeholder={copy.namePh}
          required
          pattern={NAME_PATTERN}
          maxLength={LEAD_MAX_NAME}
        />
      </label>
      <label className={styles.field}>
        <span>{copy.mobile}</span>
        <input
          className={styles.input}
          type="tel"
          inputMode="tel"
          dir="ltr"
          value={mobile}
          onChange={(e) => {
            onMobile(e.target.value);
          }}
          placeholder="05xxxxxxxx"
          required
          maxLength={LEAD_MAX_MOBILE}
          aria-invalid={mobileError !== null}
          aria-describedby={mobileError === null ? undefined : MOBILE_ERROR_ID}
        />
        {mobileError === null ? null : (
          <span id={MOBILE_ERROR_ID} className={styles.fieldError} role="alert">
            {mobileError}
          </span>
        )}
      </label>
    </>
  );
}

/** قائمتا الهدف والوقت المفضّل؛ فُصلتا عن النموذج للسبب نفسه. */
function TrialChoiceFields({
  copy,
  goal,
  slot,
  onGoal,
  onSlot,
}: {
  readonly copy: TrialCopyText;
  readonly goal: TrialGoal;
  readonly slot: TrialSlot;
  readonly onGoal: (next: TrialGoal) => void;
  readonly onSlot: (next: TrialSlot) => void;
}) {
  return (
    <>
      <label className={styles.field}>
        <span>{copy.goal}</span>
        <select
          className={styles.select}
          value={goal}
          onChange={(e) => {
            onGoal(TRIAL_GOALS.find((key) => key === e.target.value) ?? goal);
          }}
        >
          {TRIAL_GOALS.map((key) => (
            <option key={key} value={key}>
              {copy.goals[key]}
            </option>
          ))}
        </select>
      </label>
      <label className={styles.field}>
        <span>{copy.slot}</span>
        <select
          className={styles.select}
          value={slot}
          onChange={(e) => {
            onSlot(TRIAL_SLOTS.find((key) => key === e.target.value) ?? slot);
          }}
        >
          {TRIAL_SLOTS.map((key) => (
            <option key={key} value={key}>
              {copy.slots[key]}
            </option>
          ))}
        </select>
      </label>
    </>
  );
}

/**
 * يطلب الرمز من الخادم، وهو يتحقق ويحفظ الطلب قبل أن يرجعه (القرار 162). null: الخادم رفض الجوال. تعذّر
 * الوصول إلى الخادم لا يحرم الزائر رمزه: يُشتق محليًا (`offlinePassCode`)، ويبقى تأكيد واتساب قناته.
 */
async function issuePass(lead: {
  readonly name: string;
  readonly mobile: string;
  readonly goal: TrialGoal;
  readonly slot: TrialSlot;
  readonly locale: Locale;
}): Promise<string | null> {
  try {
    const result = await requestTrialPassAction(lead);
    if (result.ok) {
      return result.code;
    }
    return result.reason === "mobile" ? null : offlinePassCode(lead.mobile);
  } catch {
    return offlinePassCode(lead.mobile);
  }
}

export function FreeTrialForm({
  locale,
  whatsappBaseHref,
  mobileInvalid,
  privacy,
}: FreeTrialFormProps) {
  const isAr = locale === "ar";
  const copy = TrialCopy(isAr);
  const [name, setName] = useState("");
  const [mobile, setMobile] = useState("");
  const [goal, setGoal] = useState<TrialGoal>(TRIAL_GOALS[0]);
  const [slot, setSlot] = useState<TrialSlot>(DEFAULT_SLOT);
  const [issuedCode, setIssuedCode] = useState<string | null>(null);
  const [mobileError, setMobileError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const handleSubmit = async (ev: SyntheticEvent<HTMLFormElement>) => {
    ev.preventDefault();
    setMobileError(null);
    setPending(true);
    const code = await issuePass({ name, mobile, goal, slot, locale });
    setPending(false);
    if (code === null) {
      setMobileError(mobileInvalid);
      return;
    }
    setIssuedCode(code);
  };

  if (issuedCode !== null) {
    return (
      <IssuedPassView
        isAr={isAr}
        name={name}
        mobile={mobile}
        goal={copy.goals[goal]}
        slot={copy.slots[slot]}
        issuedCode={issuedCode}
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
        mobileError={mobileError}
        onName={setName}
        onMobile={setMobile}
      />
      <TrialChoiceFields copy={copy} goal={goal} slot={slot} onGoal={setGoal} onSlot={setSlot} />
      <button type="submit" className={buttonClass("primary", true)} disabled={pending}>
        <Icon name="spark" />
        <span>{copy.cta}</span>
      </button>
      <p className={styles.privacy}>{privacy}</p>
    </form>
  );
}
