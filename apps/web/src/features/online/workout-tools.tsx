"use client";

import { useEffect, useState } from "react";
import type { LoggedSetSummary } from "@/server/online/twin";
import { logWorkoutSetAction } from "@/server/online/twin-actions";
import styles from "./workout-player.module.css";

const REST_SHORT_SEC = 45;
const REST_MEDIUM_SEC = 60;
const REST_LONG_SEC = 90;
const PRESET_SECONDS = [REST_SHORT_SEC, REST_MEDIUM_SEC, REST_LONG_SEC] as const;
const DEFAULT_REST_SECONDS = REST_MEDIUM_SEC;
const TICK_MS = 1000;
const SECONDS_PER_MIN = 60;
const TENTHS_PER_KG = 10;

function formatClock(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / SECONDS_PER_MIN);
  const secs = totalSeconds % SECONDS_PER_MIN;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function RestTimer({
  defaultSeconds = DEFAULT_REST_SECONDS,
}: {
  readonly defaultSeconds?: number;
}) {
  const [seconds, setSeconds] = useState(defaultSeconds);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    if (!running || seconds <= 0) return;
    const id = setInterval(() => {
      setSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, TICK_MS);
    return () => {
      clearInterval(id);
    };
  }, [running, seconds]);

  return (
    <div className={styles.timerCard}>
      <p className={styles.muscleLabel}>مؤقّت الراحة بين الجولات</p>
      <div className={styles.timerReadout} dir="ltr" aria-live="polite">
        {formatClock(seconds)}
      </div>
      <div className={styles.timerButtons}>
        <button
          type="button"
          className="mo-primary"
          onClick={() => {
            setRunning((v) => !v);
          }}
        >
          {running ? "إيقاف مؤقت" : "بدء المؤقّت"}
        </button>
        {PRESET_SECONDS.map((preset) => (
          <button
            key={preset}
            type="button"
            className={styles.presetBtn}
            onClick={() => {
              setRunning(false);
              setSeconds(preset);
            }}
          >
            {preset}ث
          </button>
        ))}
      </div>
    </div>
  );
}

function SetInputs({ nextSet }: { readonly nextSet: number }) {
  return (
    <div className={styles.setFields}>
      <label className={styles.field}>
        <span>رقم الجولة</span>
        <input
          name="setNumber"
          type="number"
          min={1}
          max={20}
          defaultValue={String(nextSet)}
          className={styles.input}
          required
        />
      </label>
      <label className={styles.field}>
        <span>التكرارات</span>
        <input
          name="reps"
          type="number"
          min={1}
          max={500}
          defaultValue="12"
          className={styles.input}
          required
        />
      </label>
      <label className={styles.field}>
        <span>الوزن المضاف (كجم)</span>
        <input
          name="weightKg"
          type="number"
          step="0.5"
          min={0}
          max={500}
          defaultValue="0"
          className={styles.input}
          required
        />
      </label>
      <label className={styles.field}>
        <span>الجهد RPE (1–10)</span>
        <input
          name="rpe"
          type="number"
          min={1}
          max={10}
          defaultValue="7"
          className={styles.input}
          required
        />
      </label>
    </div>
  );
}

export function SetLogger({
  activityKey,
  loggedSets,
}: {
  readonly activityKey: string;
  readonly loggedSets: readonly LoggedSetSummary[];
}) {
  const nextSet = loggedSets.length + 1;
  return (
    <div className={styles.loggerCard}>
      <p className={styles.muscleLabel}>تسجيل الجولة (يحدّث التوأم الرقمي فورًا)</p>
      <form action={logWorkoutSetAction} className="mo-stack">
        <input type="hidden" name="activityKey" value={activityKey} />
        <input type="hidden" name="blockIndex" value="0" />
        <SetInputs nextSet={nextSet} />
        <button type="submit" className="mo-primary">
          حفظ الجولة
        </button>
      </form>
      {loggedSets.length > 0 && (
        <ul className={styles.loggedList}>
          {loggedSets.map((row) => (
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
      )}
    </div>
  );
}
