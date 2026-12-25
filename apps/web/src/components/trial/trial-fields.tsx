import type { TrialGoal, TrialSlot } from "@masar/domain";
import { LEAD_MAX_MOBILE, LEAD_MAX_NAME } from "@/config/leads";
import styles from "./free-trial.module.css";
import {
  TRIAL_GOAL_LABELS,
  TRIAL_GOAL_ORDER as TRIAL_GOALS,
  TRIAL_SLOT_LABELS,
  TRIAL_SLOT_ORDER as TRIAL_SLOTS,
} from "./trial-options";

const MOBILE_ERROR_ID = "trial-mobile-error";
/** اسم فيه محرف غير المسافة: `required` وحدها تقبل مسافات فقط. رسالة المتصفح نفسها. */
const NAME_PATTERN = ".*\\S.*";

export function TrialCopy(isAr: boolean) {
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

export type TrialCopyText = ReturnType<typeof TrialCopy>;

/** حقلا الاسم والجوال؛ فُصلا عن النموذج ليبقى ضمن حد طول الدالة، والناتج نفسه. */
export function TrialContactFields({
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
export function TrialChoiceFields({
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
