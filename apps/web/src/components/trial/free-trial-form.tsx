"use client";

import { useState, type SyntheticEvent } from "react";
import { buttonClass } from "@/components/ui/button-link";
import { Icon } from "@/components/ui/icon";
import type { Locale } from "@/i18n/locales";
import styles from "./free-trial.module.css";

interface FreeTrialFormProps {
  readonly locale: Locale;
  readonly whatsappBaseHref: string;
}

const PASS_PREFIX = "MSR-DAY-";
const CODE_SLICE_LEN = 4;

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
    goals: isAr
      ? ["حرق الدهون واللياقة", "بناء العضل والقوة", "التأهيل والاستشفاء", "التدريب الشخصي (PT)"]
      : [
          "Fat loss & fitness",
          "Muscle & strength",
          "Recovery & mobility",
          "Personal Training (PT)",
        ],
    slot: isAr ? "الوقت المفضّل للزيارة" : "Preferred Visit Time",
    slots: isAr
      ? ["الصباح (6ص – 12م)", "العصر (1م – 5م)", "المساء (5م – 10م)"]
      : ["Morning (6am – 12pm)", "Afternoon (1pm – 5pm)", "Evening (5pm – 10pm)"],
    cta: isAr ? "احجز تذكرة التجربة المجانية الآن ←" : "Claim Free Day Pass Now →",
  };
}

type TrialCopyText = ReturnType<typeof TrialCopy>;

/** حقلا الاسم والجوال؛ فُصلا عن النموذج ليبقى ضمن حد طول الدالة، والناتج نفسه. */
function TrialContactFields({
  copy,
  name,
  mobile,
  onName,
  onMobile,
}: {
  readonly copy: TrialCopyText;
  readonly name: string;
  readonly mobile: string;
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
          maxLength={80}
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
          maxLength={20}
        />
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
  readonly goal: string;
  readonly slot: string;
  readonly onGoal: (next: string) => void;
  readonly onSlot: (next: string) => void;
}) {
  return (
    <>
      <label className={styles.field}>
        <span>{copy.goal}</span>
        <select
          className={styles.select}
          value={goal}
          onChange={(e) => {
            onGoal(e.target.value);
          }}
        >
          {copy.goals.map((g) => (
            <option key={g}>{g}</option>
          ))}
        </select>
      </label>
      <label className={styles.field}>
        <span>{copy.slot}</span>
        <select
          className={styles.select}
          value={slot}
          onChange={(e) => {
            onSlot(e.target.value);
          }}
        >
          {copy.slots.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </label>
    </>
  );
}

export function FreeTrialForm({ locale, whatsappBaseHref }: FreeTrialFormProps) {
  const isAr = locale === "ar";
  const copy = TrialCopy(isAr);
  const [name, setName] = useState("");
  const [mobile, setMobile] = useState("");
  const [goal, setGoal] = useState(copy.goals[0] ?? "");
  const [slot, setSlot] = useState(copy.slots[2] ?? "");
  const [issuedCode, setIssuedCode] = useState<string | null>(null);

  const handleSubmit = (ev: SyntheticEvent<HTMLFormElement>) => {
    ev.preventDefault();
    const digits = mobile.replace(/\D/g, "");
    const suffix = digits.slice(-CODE_SLICE_LEN) || "2027";
    setIssuedCode(`${PASS_PREFIX}${suffix}`);
  };

  if (issuedCode !== null) {
    return (
      <IssuedPassView
        isAr={isAr}
        name={name}
        mobile={mobile}
        goal={goal}
        slot={slot}
        issuedCode={issuedCode}
        whatsappBaseHref={whatsappBaseHref}
      />
    );
  }

  return (
    <form onSubmit={handleSubmit} className={styles.form}>
      <TrialContactFields
        copy={copy}
        name={name}
        mobile={mobile}
        onName={setName}
        onMobile={setMobile}
      />
      <TrialChoiceFields copy={copy} goal={goal} slot={slot} onGoal={setGoal} onSlot={setSlot} />
      <button type="submit" className={buttonClass("primary", true)}>
        <Icon name="spark" />
        <span>{copy.cta}</span>
      </button>
    </form>
  );
}
