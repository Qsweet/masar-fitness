"use client";

import type { AgeBracket, DailyActivity, FemaleStage, OnlineGender } from "@masar/domain";
import { useState } from "react";
import { cx } from "@/lib/cx";
import type { ExtendedProfileMeta } from "@/server/online/portal";
import { updatePersonalProfile } from "@/server/online/portal-actions";
import styles from "./account-luxury.module.css";

const GENDER_OPTS: readonly { readonly id: OnlineGender; readonly label: string; readonly sub: string }[] = [
  { id: "male", label: "للرجال", sub: "هوية ذهبية ومعادلات رجالية" },
  { id: "female", label: "للنساء", sub: "هوية شامبين ومعادلات أنثوية" },
];

const AGE_OPTS: readonly { readonly id: AgeBracket; readonly label: string }[] = [
  { id: "18_30", label: "18–30 سنة" },
  { id: "31_45", label: "31–45 سنة" },
  { id: "46_plus", label: "+46 سنة" },
];

const ACTIVITY_OPTS: readonly { readonly id: DailyActivity; readonly label: string }[] = [
  { id: "desk", label: "عمل مكتبي" },
  { id: "moderate", label: "حركة متوسطة" },
  { id: "active", label: "عمل نشط" },
];

const STAGE_OPTS: readonly { readonly id: FemaleStage; readonly label: string }[] = [
  { id: "standard", label: "غير حامل" },
  { id: "pregnant", label: "حامل (وضع آمن)" },
  { id: "postpartum_nursing", label: "بعد الولادة / مرضعة" },
];

function PillGroup<T extends string>({
  title,
  value,
  options,
  onChange,
}: {
  readonly title: string;
  readonly value: T;
  readonly options: readonly { readonly id: T; readonly label: string }[];
  readonly onChange: (next: T) => void;
}) {
  return (
    <div className={styles.fieldGroup}>
      <span className={styles.fieldLabel}>{title}</span>
      <div className={styles.pillGrid} role="radiogroup" aria-label={title}>
        {options.map((opt) => {
          const active = opt.id === value;
          return (
            <button
              key={opt.id}
              type="button"
              role="radio"
              aria-checked={active}
              className={cx(styles.pillBtn, active && styles.pillActive)}
              onClick={() => { onChange(opt.id); }}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * محرّر الهوية والوضع الشخصي الفاخر (بدون قوائم منسدلة تقليدية):
 * بطاقات وأزرار زجاجية لمسية تفاعلية تتكيّف فوريًا مع الجنس والعمر ونمط الحياة والمرحلة النسائية.
 */
export function AccountProfileEditor({ meta }: { readonly meta: ExtendedProfileMeta }) {
  const [gender, setGender] = useState<OnlineGender>(meta.gender ?? "male");
  const [ageBracket, setAgeBracket] = useState<AgeBracket>(meta.ageBracket ?? "18_30");
  const [dailyActivity, setDailyActivity] = useState<DailyActivity>(meta.dailyActivity ?? "moderate");
  const [femaleStage, setFemaleStage] = useState<FemaleStage>(meta.femaleStage ?? "standard");

  return (
    <form className={styles.editorForm} action={updatePersonalProfile}>
      <input type="hidden" name="gender" value={gender} />
      <input type="hidden" name="ageBracket" value={ageBracket} />
      <input type="hidden" name="dailyActivity" value={dailyActivity} />
      <input type="hidden" name="femaleStage" value={gender === "female" ? femaleStage : "standard"} />

      <div className={styles.fieldGroup}>
        <span className={styles.fieldLabel}>الوضع والهوية البصرية</span>
        <div className={styles.genderGrid} role="radiogroup" aria-label="الوضع والهوية">
          {GENDER_OPTS.map((opt) => {
            const active = opt.id === gender;
            return (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={active}
                className={cx(styles.genderCard, active && styles.genderCardActive)}
                onClick={() => { setGender(opt.id); }}
              >
                <strong>{opt.label}</strong>
                <span>{opt.sub}</span>
              </button>
            );
          })}
        </div>
      </div>

      <PillGroup title="الفئة العمرية" value={ageBracket} options={AGE_OPTS} onChange={setAgeBracket} />
      <PillGroup title="نمط الحياة والحركة اليومية" value={dailyActivity} options={ACTIVITY_OPTS} onChange={setDailyActivity} />
      {gender === "female" && (
        <PillGroup title="الحالة الحالية (لتكييف الأمان والتغذية)" value={femaleStage} options={STAGE_OPTS} onChange={setFemaleStage} />
      )}

      <button type="submit" className="mo-primary">
        حفظ التخصيص وتحديث الواجهة الآن ←
      </button>
    </form>
  );
}
