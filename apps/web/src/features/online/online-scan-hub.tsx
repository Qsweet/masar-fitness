"use client";

import type { FemaleStage, OnlineGender } from "@masar/domain";
import { useState, type CSSProperties } from "react";
import { BodyScanCockpit } from "./body-scan-cockpit";
import { FormScanCockpit } from "./form-scan-cockpit";
import styles from "./form-scan-cockpit.module.css";

type ScanHubTab = "body" | "workout";

function accentRgbForGender(gender: OnlineGender): string {
  return gender === "female" ? "232, 180, 146" : "245, 197, 24";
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
          <strong>1. تقييم الجسم والشكل والعضلات</strong>
          <span>الجلسة الأولى · توجيه صوتي حي</span>
        </button>
        <button
          type="button"
          className={styles.hubTab}
          data-active={tab === "workout" ? "true" : "false"}
          onClick={() => {
            setTab("workout");
          }}
        >
          <strong>2. تحليل التمرين بالتكرارات</strong>
          <span>فحص الزوايا والسرعة والإرهاق</span>
        </button>
      </nav>

      {tab === "body" ? (
        <BodyScanCockpit
          gender={gender}
          femaleStage={femaleStage}
          accentRgb={accentRgb}
          onGoToWorkoutScan={() => {
            setTab("workout");
          }}
        />
      ) : (
        <FormScanCockpit gender={gender} femaleStage={femaleStage} heightCm={heightCm} />
      )}
    </div>
  );
}
