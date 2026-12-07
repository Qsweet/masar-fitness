"use client";

import type {
  AgeBracket,
  DailyActivity,
  FemaleStage,
  OnlineGender,
  OnlineGoalId,
} from "@masar/domain";
import { cx } from "@/lib/cx";
import {
  DAY_CHOICES,
  getGenderSpec,
  getGoalsForGender,
  SIM_GOAL_IDS,
} from "./yalla-start-lab-sim";
import styles from "./yalla-start-lab.module.css";

const AGE_OPTIONS: readonly { readonly id: AgeBracket; readonly label: string }[] = [
  { id: "18_30", label: "18–30 سنة" },
  { id: "31_45", label: "31–45 سنة" },
  { id: "46_plus", label: "+46 سنة" },
];

const ACTIVITY_OPTIONS: readonly { readonly id: DailyActivity; readonly label: string }[] = [
  { id: "desk", label: "عمل مكتبي" },
  { id: "moderate", label: "حركة متوسطة" },
  { id: "active", label: "عمل نشط" },
];

const FEMALE_STAGE_OPTIONS: readonly { readonly id: FemaleStage; readonly label: string }[] = [
  { id: "standard", label: "غير حامل" },
  { id: "pregnant", label: "حامل (وضع آمن)" },
  { id: "postpartum_nursing", label: "بعد الولادة / مرضعة" },
];

export interface LabStateProps {
  readonly gender: OnlineGender;
  readonly goalId: OnlineGoalId;
  readonly weightKg: number;
  readonly days: number;
  readonly ageBracket: AgeBracket;
  readonly dailyActivity: DailyActivity;
  readonly femaleStage: FemaleStage;
  readonly onGender: (g: OnlineGender) => void;
  readonly onGoal: (id: OnlineGoalId) => void;
  readonly onWeight: (kg: number) => void;
  readonly onDays: (d: number) => void;
  readonly onAge: (a: AgeBracket) => void;
  readonly onActivity: (a: DailyActivity) => void;
  readonly onFemaleStage: (s: FemaleStage) => void;
  readonly offerHref: string;
}

export function PrimaryControls(props: LabStateProps) {
  const isF = props.gender === "female";
  const goals = getGoalsForGender(props.gender);
  const spec = getGenderSpec(props.gender);

  return (
    <div className={styles.controlsBar}>
      <div className={styles.controlGroup}>
        <span className={styles.controlLabel}>
          {isF ? "1. اختاري هدفكِ الأساسي" : "1. اختر هدفك الأساسي"}
        </span>
        <div className={styles.pillRow} role="tablist" aria-label="اختر هدفك">
          {SIM_GOAL_IDS.map((id) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={id === props.goalId}
              className={cx(styles.pill, id === props.goalId && styles.pillActive)}
              onClick={() => { props.onGoal(id); }}
            >
              {goals[id].label}
            </button>
          ))}
        </div>
      </div>
      <label className={styles.controlGroup}>
        <span className={styles.controlLabel}>
          <span>{isF ? "2. وزنكِ الحالي" : "2. وزنك الحالي"}</span>
          <strong className={styles.weightVal} dir="ltr">{props.weightKg} kg</strong>
        </span>
        <input
          type="range"
          min={spec.minWeightKg}
          max={spec.maxWeightKg}
          value={props.weightKg}
          onChange={(e) => { props.onWeight(Number(e.target.value)); }}
          className={styles.slider}
        />
      </label>
      <div className={styles.controlGroup}>
        <span className={styles.controlLabel}>
          {isF ? "3. أيامكِ بالأسبوع" : "3. أيامك بالأسبوع"}
        </span>
        <div className={styles.pillRow}>
          {DAY_CHOICES.map((d) => (
            <button
              key={d}
              type="button"
              className={cx(styles.pill, props.days === d && styles.pillActive)}
              onClick={() => { props.onDays(d); }}
            >
              {d} أيام
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export function BioProfileRow(props: LabStateProps) {
  const isF = props.gender === "female";
  return (
    <div className={styles.bioBar}>
      <div className={styles.controlGroup}>
        <span className={styles.controlLabel}>الفئة العمرية</span>
        <div className={styles.pillRow}>
          {AGE_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              className={cx(styles.pillSm, props.ageBracket === opt.id && styles.pillActive)}
              onClick={() => { props.onAge(opt.id); }}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>
      <div className={styles.controlGroup}>
        <span className={styles.controlLabel}>{isF ? "نمط يومكِ وحركتكِ" : "نمط يومك وحركتك"}</span>
        <div className={styles.pillRow}>
          {ACTIVITY_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              className={cx(styles.pillSm, props.dailyActivity === opt.id && styles.pillActive)}
              onClick={() => { props.onActivity(opt.id); }}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>
      {isF && (
        <div className={styles.controlGroup}>
          <span className={styles.controlLabel}>حالتكِ الحالية (لتكييف الأمان والتغذية)</span>
          <div className={styles.pillRow}>
            {FEMALE_STAGE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={cx(styles.pillSm, props.femaleStage === opt.id && styles.pillActive)}
                onClick={() => { props.onFemaleStage(opt.id); }}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
