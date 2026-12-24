"use client";

import type { AgeBracket, DailyActivity, FemaleStage, OnlineGender } from "@masar/domain";
import { useState } from "react";
import { cx } from "@/lib/cx";
import type { ExtendedProfileMeta } from "@/server/online/portal";
import { updatePersonalProfile } from "@/server/online/portal-actions";
import { MemberForm } from "./member-form";
import { ACTIVITY_OPTIONS, AGE_OPTIONS, FEMALE_STAGE_OPTIONS } from "./online-display";
import { confirmedActivity, confirmedAge } from "./member-nutrition";
import styles from "./account-luxury.module.css";

const GENDER_OPTS: readonly {
  readonly id: OnlineGender;
  readonly label: string;
  readonly sub: string;
}[] = [
  { id: "male", label: "للرجال", sub: "هوية يلا ستارت النعناعية" },
  { id: "female", label: "للنساء", sub: "هوية شامبين" },
];

function PillGroup<T extends string>({
  title,
  value,
  options,
  onChange,
}: {
  readonly title: string;
  readonly value: T | undefined;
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
              onClick={() => {
                onChange(opt.id);
              }}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function GenderCards({
  gender,
  onChange,
}: {
  readonly gender: OnlineGender;
  readonly onChange: (next: OnlineGender) => void;
}) {
  return (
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
              onClick={() => {
                onChange(opt.id);
              }}
            >
              <strong>{opt.label}</strong>
              <span>{opt.sub}</span>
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
  const [ageBracket, setAgeBracket] = useState<AgeBracket | undefined>(confirmedAge(meta));
  const [dailyActivity, setDailyActivity] = useState<DailyActivity | undefined>(
    confirmedActivity(meta),
  );
  const [femaleStage, setFemaleStage] = useState<FemaleStage>(meta.femaleStage ?? "standard");

  return (
    <MemberForm className={styles.editorForm} action={updatePersonalProfile}>
      <input type="hidden" name="gender" value={gender} />
      {ageBracket && <input type="hidden" name="ageBracket" value={ageBracket} />}
      {dailyActivity && <input type="hidden" name="dailyActivity" value={dailyActivity} />}
      <input
        type="hidden"
        name="femaleStage"
        value={gender === "female" ? femaleStage : "standard"}
      />

      <GenderCards gender={gender} onChange={setGender} />

      <PillGroup
        title="الفئة العمرية"
        value={ageBracket}
        options={AGE_OPTIONS}
        onChange={setAgeBracket}
      />
      <PillGroup
        title="نمط الحياة والحركة اليومية"
        value={dailyActivity}
        options={ACTIVITY_OPTIONS}
        onChange={setDailyActivity}
      />
      {gender === "female" && (
        <PillGroup
          title="الحالة الحالية (لتكييف الأمان والتغذية)"
          value={femaleStage}
          options={FEMALE_STAGE_OPTIONS}
          onChange={setFemaleStage}
        />
      )}

      <button type="submit" className="mo-primary">
        حفظ التخصيص وتحديث الواجهة الآن ←
      </button>
    </MemberForm>
  );
}
