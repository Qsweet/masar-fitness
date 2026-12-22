"use client";

import styles from "./workout-player.module.css";

export function MiniLegSvg({ primary }: { readonly primary: boolean }) {
  return (
    <svg className={styles.miniAnatomy} viewBox="0 0 60 88" aria-hidden="true">
      <rect className={styles.bodyBase} x="16" y="6" width="28" height="22" rx="8" />
      <rect
        className={primary ? styles.musclePrimary : styles.bodyBase}
        x="14"
        y="30"
        width="13"
        height="30"
        rx="6"
      />
      <rect
        className={primary ? styles.musclePrimary : styles.bodyBase}
        x="33"
        y="30"
        width="13"
        height="30"
        rx="6"
      />
      <rect
        className={primary ? styles.bodyBase : styles.muscleSecondary}
        x="16"
        y="62"
        width="10"
        height="22"
        rx="5"
      />
      <rect
        className={primary ? styles.bodyBase : styles.muscleSecondary}
        x="34"
        y="62"
        width="10"
        height="22"
        rx="5"
      />
    </svg>
  );
}

const HEAD_Y_SQUAT = 28;
const HEAD_Y_STAND = 16;

export function PhaseFigureSvg({ pose }: { readonly pose: "stand" | "squat" | "rise" }) {
  const isSquat = pose === "squat";
  return (
    <svg className={styles.phaseSvg} viewBox="0 0 80 100" aria-hidden="true">
      <circle
        className={styles.phaseStroke}
        cx="40"
        cy={isSquat ? HEAD_Y_SQUAT : HEAD_Y_STAND}
        r="7"
      />
      {isSquat ? (
        <>
          <path className={styles.phaseStroke} d="M40 35 L32 58 L52 62 L46 88" />
          <path className={styles.phaseStroke} d="M38 42 L62 42" />
        </>
      ) : (
        <>
          <path className={styles.phaseStroke} d="M40 23 L40 56 L34 88 M40 56 L46 88" />
          <path className={styles.phaseStroke} d="M26 36 L54 36" />
        </>
      )}
    </svg>
  );
}
