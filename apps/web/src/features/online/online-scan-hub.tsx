"use client";

import type { FemaleStage, OnlineGender } from "@masar/domain";
import { useState, type CSSProperties } from "react";
import { BodyScanCockpit } from "./body-scan-cockpit";
import { FormScanCockpit } from "./form-scan-cockpit";
import { RppgScanCockpit } from "./rppg-scan-cockpit";
import styles from "./form-scan-cockpit.module.css";

type ScanHubTab = "body" | "workout" | "pulse";

function accentRgbForGender(gender: OnlineGender): string {
  return gender === "female" ? "232, 180, 146" : "28, 229, 166";
}

export function OnlineScanHub({
  gender = "male",
  femaleStage = "standard",
  heightCm,
}: {
  readonly gender?: OnlineGender;
  readonly femaleStage?: FemaleStage;
  readonly heightCm?: number | undefined;
}) {
  const [tab, setTab] = useState<ScanHubTab>("body");
  const accentRgb = accentRgbForGender(gender);

  return (
    <div className={styles.shell} style={{ "--mo-accent-rgb": accentRgb } as CSSProperties}>
      <nav className={styles.hubTabs} aria-label="أوضاع محلل الأداء الذكي">
        <button
          type="button"
          className={styles.hubTab}
          data-active={tab === "body" ? "true" : "false"}
          onClick={() => {
            setTab("body");
          }}
        >
          <strong>تقييم القوام 3D</strong>
          <span>الجلسة الأولى · بالصوت</span>
        </button>
        <button
          type="button"
          className={styles.hubTab}
          data-active={tab === "workout" ? "true" : "false"}
          onClick={() => {
            setTab("workout");
          }}
        >
          <strong>عدّ التكرارات 3D</strong>
          <span>متابعة وإيقاع 3-1-1</span>
        </button>
        <button
          type="button"
          className={styles.hubTab}
          data-active={tab === "pulse" ? "true" : "false"}
          onClick={() => {
            setTab("pulse");
          }}
        >
          <strong>النبض والاستشفاء</strong>
          <span>قياس بالكاميرا (16 ث)</span>
        </button>
      </nav>

      {tab === "body" && (
        <BodyScanCockpit
          gender={gender}
          femaleStage={femaleStage}
          accentRgb={accentRgb}
          onGoToWorkoutScan={() => {
            setTab("workout");
          }}
        />
      )}
      {tab === "workout" && (
        <FormScanCockpit gender={gender} femaleStage={femaleStage} heightCm={heightCm} />
      )}
      {tab === "pulse" && <RppgScanCockpit />}
    </div>
  );
}
