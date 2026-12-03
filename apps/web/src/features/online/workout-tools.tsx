"use client";

import { useState, useTransition } from "react";
import type { LoggedSetSummary } from "@/server/online/twin";
import { logWorkoutSetInstantAction } from "@/server/online/twin-actions";
import styles from "./workout-player.module.css";

export { RestTimer } from "./rest-timer";

const TENTHS_PER_KG = 10;
const WEIGHT_STEP_KG = 2.5;
const DEFAULT_REPS = 12;
const DEFAULT_RPE = 7;
const MAX_WEIGHT_KG = 500;
const MAX_REPS = 500;
const RPE_6 = 6;
const RPE_7 = 7;
const RPE_8 = 8;
const RPE_9 = 9;
const RPE_10 = 10;
const RPE_CHOICES = [RPE_6, RPE_7, RPE_8, RPE_9, RPE_10] as const;

function StepperControl({
  label,
  valueText,
  onMinus,
  onPlus,
  minusLabel,
  plusLabel,
}: {
  readonly label: string;
  readonly valueText: string;
  readonly onMinus: () => void;
  readonly onPlus: () => void;
  readonly minusLabel: string;
  readonly plusLabel: string;
}) {
  return (
    <div className={styles.field}>
      <span>{label}</span>
      <div className={styles.stepperRow}>
        <button type="button" className={styles.stepPill} onClick={onMinus}>
          {minusLabel}
        </button>
        <strong className={styles.stepReadout} dir="ltr">
          {valueText}
        </strong>
        <button type="button" className={styles.stepPill} onClick={onPlus}>
          {plusLabel}
        </button>
      </div>
    </div>
  );
}

function RpeSelector({
  rpe,
  onSelect,
}: {
  readonly rpe: number;
  readonly onSelect: (v: number) => void;
}) {
  return (
    <div className={styles.field}>
      <span>الجهد RPE (بلمسة واحدة)</span>
      <div className={styles.rpePills} role="radiogroup" aria-label="مستوى الجهد RPE">
        {RPE_CHOICES.map((val) => (
          <button
            key={val}
            type="button"
            role="radio"
            aria-checked={rpe === val}
            className={rpe === val ? styles.rpeBtnActive : styles.rpeBtn}
            onClick={() => {
              onSelect(val);
            }}
          >
            {val}
          </button>
        ))}
      </div>
    </div>
  );
}

function LoggedSetsList({ sets }: { readonly sets: readonly LoggedSetSummary[] }) {
  if (sets.length === 0) return null;
  return (
    <ul className={styles.loggedList}>
      {sets.map((row) => (
        <li
          key={`${String(row.blockIndex)}-${String(row.setNumber)}`}
          className={styles.loggedRow}
        >
          <span>جولة {row.setNumber}</span>
          <span dir="ltr">
            {row.reps} reps · {row.weightTenths / TENTHS_PER_KG} kg · RPE {row.rpe}
          </span>
        </li>
      ))}
    </ul>
  );
}

function WeightAndRepsSteppers({
  weightKg,
  reps,
  onWeight,
  onReps,
}: {
  readonly weightKg: number;
  readonly reps: number;
  readonly onWeight: (fn: (w: number) => number) => void;
  readonly onReps: (fn: (r: number) => number) => void;
}) {
  return (
    <div className={styles.setFields}>
      <StepperControl
        label="الوزن (كجم)"
        valueText={`${String(weightKg)} kg`}
        minusLabel="-2.5"
        plusLabel="+2.5"
        onMinus={() => { onWeight((w) => Math.max(0, Number((w - WEIGHT_STEP_KG).toFixed(1)))); }}
        onPlus={() => { onWeight((w) => Math.min(MAX_WEIGHT_KG, Number((w + WEIGHT_STEP_KG).toFixed(1)))); }}
      />
      <StepperControl
        label="التكرارات"
        valueText={String(reps)}
        minusLabel="-1"
        plusLabel="+1"
        onMinus={() => { onReps((r) => Math.max(1, r - 1)); }}
        onPlus={() => { onReps((r) => Math.min(MAX_REPS, r + 1)); }}
      />
    </div>
  );
}

/** مسجّل جولات ميداني بيد واحدة: يرث وزن وتكرار الجولة السابقة ويحفظ فورًا بلا إعادة تحميل. */
export function SetLogger({
  activityKey,
  loggedSets,
  blockIndex = 0,
  onSetSaved,
}: {
  readonly activityKey: string;
  readonly loggedSets: readonly LoggedSetSummary[];
  readonly blockIndex?: number;
  readonly onSetSaved?: () => void;
}) {
  const [sets, setSets] = useState<readonly LoggedSetSummary[]>(loggedSets);
  const last = sets[sets.length - 1];
  const [reps, setReps] = useState(last?.reps ?? DEFAULT_REPS);
  const [weightKg, setWeightKg] = useState(last ? last.weightTenths / TENTHS_PER_KG : 0);
  const [rpe, setRpe] = useState(last?.rpe ?? DEFAULT_RPE);
  const [pending, startTransition] = useTransition();
  const nextSet = sets.length + 1;

  function handleSave(): void {
    const optimisticRow: LoggedSetSummary = {
      blockIndex,
      setNumber: nextSet,
      reps,
      weightTenths: Math.round(weightKg * TENTHS_PER_KG),
      rpe,
    };
    setSets((prev) => [...prev, optimisticRow]);
    onSetSaved?.();
    startTransition(async () => {
      const res = await logWorkoutSetInstantAction({
        activityKey,
        blockIndex,
        setNumber: nextSet,
        reps,
        weightKg,
        rpe,
      });
      if (!res.ok) setSets((prev) => prev.filter((item) => item.setNumber !== nextSet));
    });
  }

  return (
    <div className={styles.loggerCard}>
      <p className={styles.muscleLabel}>تسجيل الجولة {nextSet} (يرث وزن الجولة السابقة تلقائيًا)</p>
      <WeightAndRepsSteppers
        weightKg={weightKg}
        reps={reps}
        onWeight={setWeightKg}
        onReps={setReps}
      />
      <RpeSelector rpe={rpe} onSelect={setRpe} />
      <button type="button" className="mo-primary" disabled={pending} onClick={handleSave}>
        {pending ? "جارٍ الحفظ..." : `حفظ الجولة ${String(nextSet)} وبدء الراحة`}
      </button>
      <LoggedSetsList sets={sets} />
    </div>
  );
}
