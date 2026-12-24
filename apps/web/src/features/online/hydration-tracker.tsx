"use client";

import { unstable_rethrow } from "next/navigation";
import { useOptimistic, useState, useTransition } from "react";
import { adjustHydrationAction } from "@/server/online/engagement-actions";
import styles from "./gamification-bar.module.css";
import { saveText } from "./save-text";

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

interface Counts {
  readonly water: number;
  readonly protein: number;
}

function addCounts(counts: Counts, delta: Counts): Counts {
  return {
    water: Math.max(0, Math.min(MAX_WATER_CUPS, counts.water + delta.water)),
    protein: Math.max(0, Math.min(MAX_PROTEIN_GRAMS, counts.protein + delta.protein)),
  };
}

/** العدد كما حفظه الخادم، أو `null` إن رفض أو لم يصل. */
async function saveCounts(delta: Counts): Promise<Counts | null> {
  try {
    const saved = await adjustHydrationAction(delta.water, delta.protein);
    return saved.ok ? { water: saved.waterCups, protein: saved.proteinGrams } : null;
  } catch (error) {
    unstable_rethrow(error);
    return null;
  }
}

function useHydrationCounts(initial: Counts) {
  const [saved, setSaved] = useState(initial);
  const [shown, addDelta] = useOptimistic(saved, addCounts);
  const [failed, setFailed] = useState(false);
  const [pending, startTransition] = useTransition();

  function adjust(delta: Counts): void {
    tapHaptic();
    setFailed(false);
    startTransition(async () => {
      addDelta(delta);
      const next = await saveCounts(delta);
      startTransition(() => {
        if (next) setSaved(next);
        else setFailed(true);
      });
    });
  }

  return { shown, failed, pending, adjust };
}

/**
 * عدّاد فوري للماء والبروتين بدون قفزة أو إعادة تحميل للصفحة (Optimistic Instant UX). الإخفاق يعيده إلى آخر
 * رقم محفوظ مع تنبيه (EA-064). لا زر إعادة: التعديل زيادة لا قيمة، وطلب وصل وضاع رده يُحسب مرتين لو أُعيد.
 */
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
  const { shown, failed, pending, adjust } = useHydrationCounts({
    water: initialWater,
    protein: initialProtein,
  });

  return (
    <div className={styles.card}>
      <div className={styles.trackerHead}>
        <p className={styles.rankTitle}>الترطيب والبروتين اليوم</p>
        <span className={styles.xpMeta}>{pending ? saveText.saving : "حفظ تلقائي فوري"}</span>
      </div>
      <div className={styles.hydrationRow}>
        <MetricCard
          label="أكواب الماء"
          value={shown.water}
          goal={waterGoal}
          unit=""
          step={WATER_STEP}
          addLabel="+1 كوب ماء"
          onAdjust={(d) => {
            adjust({ water: d, protein: 0 });
          }}
        />
        <MetricCard
          label="البروتين اليومي (جم)"
          value={shown.protein}
          goal={proteinGoal}
          unit="g"
          step={PROTEIN_STEP}
          addLabel="+25 جم بروتين"
          onAdjust={(d) => {
            adjust({ water: 0, protein: d });
          }}
        />
      </div>
      {failed && (
        <p className="mo-notice" role="alert">
          {saveText.hydrationFailed}
        </p>
      )}
    </div>
  );
}
