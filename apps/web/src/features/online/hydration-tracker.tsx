"use client";

import { useState, useTransition } from "react";
import { adjustHydrationAction } from "@/server/online/engagement-actions";
import styles from "./gamification-bar.module.css";

const WATER_STEP = 1;
const PROTEIN_STEP = 25;
const MAX_WATER_CUPS = 30;
const MAX_PROTEIN_GRAMS = 400;
const HAPTIC_TAP_MS = 15;

function tapHaptic(): void {
  if (typeof navigator !== "undefined" && "vibrate" in navigator) {
    try {
      navigator.vibrate(HAPTIC_TAP_MS);
    } catch {
      // تجاهل قيود الاهتزاز
    }
  }
}

function MetricCard({
  label,
  value,
  goal,
  unit,
  step,
  addLabel,
  onAdjust,
}: {
  readonly label: string;
  readonly value: number;
  readonly goal: number;
  readonly unit: string;
  readonly step: number;
  readonly addLabel: string;
  readonly onAdjust: (delta: number) => void;
}) {
  return (
    <div className={styles.trackerBox}>
      <div className={styles.trackerHead}>
        <span>{label}</span>
        <span dir="ltr">
          {value} / {goal}
          {unit}
        </span>
      </div>
      <progress className={styles.meter} max={goal} value={Math.min(goal, value)} />
      <div className={styles.trackerBtns}>
        <button
          type="button"
          className={styles.stepBtn}
          onClick={() => {
            onAdjust(step);
          }}
        >
          {addLabel}
        </button>
        <button
          type="button"
          className={styles.stepBtn}
          disabled={value <= 0}
          onClick={() => {
            onAdjust(-step);
          }}
        >
          -{step}
        </button>
      </div>
    </div>
  );
}

/** عدّاد فوري للماء والبروتين بدون قفزة أو إعادة تحميل للصفحة (Optimistic Instant UX). */
export function HydrationTracker({
  initialWater,
  initialProtein,
  waterGoal,
  proteinGoal,
}: {
  readonly initialWater: number;
  readonly initialProtein: number;
  readonly waterGoal: number;
  readonly proteinGoal: number;
}) {
  const [water, setWater] = useState(initialWater);
  const [protein, setProtein] = useState(initialProtein);
  const [pending, startTransition] = useTransition();

  function adjust(waterDelta: number, proteinDelta: number): void {
    tapHaptic();
    setWater((prev) => Math.max(0, Math.min(MAX_WATER_CUPS, prev + waterDelta)));
    setProtein((prev) => Math.max(0, Math.min(MAX_PROTEIN_GRAMS, prev + proteinDelta)));
    startTransition(async () => {
      const saved = await adjustHydrationAction(waterDelta, proteinDelta);
      if (saved.ok) {
        setWater(saved.waterCups);
        setProtein(saved.proteinGrams);
      }
    });
  }

  return (
    <div className={styles.card}>
      <div className={styles.trackerHead}>
        <p className={styles.rankTitle}>الترطيب والبروتين اليوم</p>
        <span className={styles.xpMeta}>{pending ? "جارٍ الحفظ..." : "حفظ تلقائي فوري"}</span>
      </div>
      <div className={styles.hydrationRow}>
        <MetricCard
          label="أكواب الماء"
          value={water}
          goal={waterGoal}
          unit=""
          step={WATER_STEP}
          addLabel="+1 كوب ماء"
          onAdjust={(d) => {
            adjust(d, 0);
          }}
        />
        <MetricCard
          label="البروتين اليومي (جم)"
          value={protein}
          goal={proteinGoal}
          unit="g"
          step={PROTEIN_STEP}
          addLabel="+25 جم بروتين"
          onAdjust={(d) => {
            adjust(0, d);
          }}
        />
      </div>
    </div>
  );
}
