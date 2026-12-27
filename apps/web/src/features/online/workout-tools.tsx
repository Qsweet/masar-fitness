"use client";

import { useState } from "react";
import type { SaveSet } from "@/server/online/set-input";
import type { LoggedSetSummary } from "@/server/online/twin";
import { SaveSetArea } from "./save-set-area";
import { useSetSaver } from "./use-set-saver";
import { MAX_SETS } from "./workout-limits";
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

function BlockPicker({
  blockTitles,
  selectedBlock,
  onSelect,
}: {
  readonly blockTitles: readonly string[];
  readonly selectedBlock: number;
  readonly onSelect: (index: number) => void;
}) {
  if (blockTitles.length <= 1) return null;
  return (
    <div className={styles.field}>
      <span>اختر التمرين</span>
      <div className={styles.rpePills} role="radiogroup" aria-label="اختيار التمرين">
        {blockTitles.map((title, idx) => (
          <button
            key={`${String(idx)}-${title}`}
            type="button"
            role="radio"
            aria-checked={selectedBlock === idx}
            className={selectedBlock === idx ? styles.rpeBtnActive : styles.rpeBtn}
            onClick={() => {
              onSelect(idx);
            }}
          >
            {`${String(idx + 1)}. ${title}`}
          </button>
        ))}
      </div>
    </div>
  );
}

function WeightInputControl({
  weightKg,
  onWeight,
}: {
  readonly weightKg: number;
  readonly onWeight: (fn: (w: number) => number) => void;
}) {
  return (
    <div className={styles.field}>
      <span>الوزن (كجم)</span>
      <div className={styles.stepperRow}>
        <button
          type="button"
          className={styles.stepPill}
          onClick={() => {
            onWeight((w) => Math.max(0, Number((w - WEIGHT_STEP_KG).toFixed(1))));
          }}
        >
          -2.5
        </button>
        <input
          type="number"
          inputMode="decimal"
          dir="ltr"
          min={0}
          max={MAX_WEIGHT_KG}
          step="0.5"
          aria-label="الوزن بالكيلوجرام"
          className={styles.stepReadout}
          value={weightKg}
          onChange={(e) => {
            const parsed = Number(e.target.value);
            if (Number.isFinite(parsed) && parsed >= 0 && parsed <= MAX_WEIGHT_KG) {
              onWeight(() => parsed);
            }
          }}
          style={{ width: "4.6rem", textAlign: "center", background: "transparent", border: 0 }}
        />
        <button
          type="button"
          className={styles.stepPill}
          onClick={() => {
            onWeight((w) => Math.min(MAX_WEIGHT_KG, Number((w + WEIGHT_STEP_KG).toFixed(1))));
          }}
        >
          +2.5
        </button>
      </div>
    </div>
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
      <WeightInputControl weightKg={weightKg} onWeight={onWeight} />
      <StepperControl
        label="التكرارات"
        valueText={String(reps)}
        minusLabel="-1"
        plusLabel="+1"
        onMinus={() => {
          onReps((r) => Math.max(1, r - 1));
        }}
        onPlus={() => {
          onReps((r) => Math.min(MAX_REPS, r + 1));
        }}
      />
    </div>
  );
}

function SetLabel({
  nextSet,
  reps,
  fromCamera,
}: {
  readonly nextSet: number;
  readonly reps: number;
  readonly fromCamera: boolean;
}) {
  // بلا عنوان لجولة لا تُسجَّل: السبب عند زر الحفظ
  if (nextSet > MAX_SETS) return null;
  return (
    <p className={styles.muscleLabel}>
      {fromCamera
        ? `تسجيل الجولة ${String(nextSet)} — تم استيراد ${String(reps)} تكرار من الكاميرا ✓`
        : `تسجيل الجولة ${String(nextSet)} (يرث وزن الجولة السابقة تلقائيًا)`}
    </p>
  );
}

/** مسجّل جولات ميداني بيد واحدة: يدعم اختيار التمرين، إدخال الوزن المباشر، ووراثة الجولة السابقة. */
export function SetLogger({
  activityKey,
  loggedSets,
  blockTitles = [],
  syncedReps,
  onSetLogged,
  saveSet,
}: {
  readonly activityKey: string;
  readonly loggedSets: readonly LoggedSetSummary[];
  readonly blockTitles?: readonly string[];
  readonly syncedReps?: { readonly count: number; readonly seq: number } | undefined;
  /** لحظة الضغط: الراحة وقت فعلي يبدأ بانتهاء الجولة، وحالة حفظها على سطرها. */
  readonly onSetLogged?: () => void;
  readonly saveSet?: SaveSet | undefined;
}) {
  const saver = useSetSaver(activityKey, loggedSets, saveSet);
  const [selectedBlock, setSelectedBlock] = useState(0);
  const blockSets = saver.rows.filter((s) => s.blockIndex === selectedBlock);
  const last = blockSets[blockSets.length - 1];
  const [reps, setReps] = useState(last?.reps ?? DEFAULT_REPS);
  const [appliedSyncSeq, setAppliedSyncSeq] = useState(0);
  const [weightKg, setWeightKg] = useState(last ? last.weightTenths / TENTHS_PER_KG : 0);
  const [rpe, setRpe] = useState(last?.rpe ?? DEFAULT_RPE);
  // لا عدد الجولات: فجوة من جولة لم تُحفظ تجعل العدد رقمَ جولة محفوظة فيُكتب فوقها
  const nextSet = Math.max(0, ...blockSets.map((row) => row.setNumber)) + 1;

  if (syncedReps && syncedReps.seq !== appliedSyncSeq) {
    setAppliedSyncSeq(syncedReps.seq);
    setReps(Math.max(1, Math.min(MAX_REPS, syncedReps.count)));
  }

  function handleSave(): void {
    const weightTenths = Math.round(weightKg * TENTHS_PER_KG);
    const set = { blockIndex: selectedBlock, setNumber: nextSet, reps, weightTenths, rpe };
    if (saver.saveSet(set)) onSetLogged?.();
  }

  return (
    <div className={styles.loggerCard}>
      <BlockPicker
        blockTitles={blockTitles}
        selectedBlock={selectedBlock}
        onSelect={setSelectedBlock}
      />
      <SetLabel nextSet={nextSet} reps={reps} fromCamera={appliedSyncSeq > 0} />
      <WeightAndRepsSteppers
        weightKg={weightKg}
        reps={reps}
        onWeight={setWeightKg}
        onReps={setReps}
      />
      <RpeSelector rpe={rpe} onSelect={setRpe} />
      <SaveSetArea
        saver={saver}
        nextSet={nextSet}
        blockSets={blockSets}
        blockTitles={blockTitles}
        onSave={handleSave}
      />
    </div>
  );
}
