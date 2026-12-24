"use client";

import type { FormScanPhase } from "@masar/domain";
import type { ReactNode } from "react";
import { Icon } from "@/components/ui/icon";
import type { ScanSourceMode } from "./form-scan-parts";
import styles from "./form-scan-cockpit.module.css";

const PHASE_LABELS: Record<FormScanPhase, string> = {
  ready: "جاهز للبدء",
  descending: "مرحلة النزول",
  bottom: "أقصى مدى",
  ascending: "مرحلة الصعود",
  lockout: "تكرار مكتمل ✓",
};

export function IdleStageOverlay({
  engineLoading,
  mode,
  exerciseNameAr,
}: {
  readonly engineLoading: boolean;
  readonly mode: ScanSourceMode;
  readonly exerciseNameAr: string;
}) {
  const title = engineLoading
    ? "جارٍ تهيئة محرك الرؤية البيوميكانيكي (33 نقطة)..."
    : mode === "camera"
      ? `جاهز لفحص تمرين ${exerciseNameAr} بالكاميرا`
      : `ارفع مقطع ${exerciseNameAr} لتحليل كل تكرار`;

  return (
    <div className={styles.emptyStage}>
      <div className={styles.emptyInner}>
        <span className={styles.emptyIcon}>
          <Icon name="spark" />
        </span>
        <h2 className={styles.emptyTitle}>{title}</h2>
        <p className={styles.emptyText}>
          {mode === "camera"
            ? "ثبّت الجوال أو اللابتوب بحيث يظهر جسمك كاملاً، ثم نفّذ 3 إلى 6 تكرارات واضحة."
            : "يتم تحليل الإطارات محلياً داخل متصفحك خلال ثوانٍ وإصدار تقرير شامل لكل تكرار."}
        </p>
      </div>
    </div>
  );
}

export function ScanFeedbackBars({
  cueAr,
  phase,
  analyzingUpload,
  uploadProgress,
  errorMsg,
}: {
  readonly cueAr: string;
  readonly phase: FormScanPhase;
  readonly analyzingUpload: boolean;
  readonly uploadProgress: number;
  readonly errorMsg: string | null;
}) {
  return (
    <>
      <div className={styles.cueBanner} aria-live="polite">
        <p className={styles.cueText}>{cueAr}</p>
        <span className={styles.phaseBadge}>{PHASE_LABELS[phase]}</span>
      </div>
      {analyzingUpload && (
        <div className={styles.progressWrap}>
          <span className={styles.groupLabel}>
            جارٍ تحليل الإطارات والزوايا محلياً... {uploadProgress}%
          </span>
          <div className={styles.progressTrack}>
            <div className={styles.progressFill} style={{ width: `${String(uploadProgress)}%` }} />
          </div>
        </div>
      )}
      {errorMsg && (
        <p className={styles.errorBox} role="alert">
          {errorMsg}
        </p>
      )}
    </>
  );
}

export function ViewportShell({
  children,
  feedback,
  toolbar,
}: {
  readonly children: ReactNode;
  readonly feedback: ReactNode;
  readonly toolbar: ReactNode;
}) {
  return (
    <div className={styles.viewportCard}>
      <div className={styles.stageFrame}>{children}</div>
      {feedback}
      {toolbar}
    </div>
  );
}

export function ApplyRepsBar({
  reps,
  onApplyReps,
}: {
  readonly reps: number;
  readonly onApplyReps?: ((reps: number) => void) | undefined;
}) {
  if (!onApplyReps || reps <= 0) return null;
  return (
    <div className={styles.toolbar}>
      <button
        type="button"
        className="mo-primary"
        onClick={() => {
          onApplyReps(reps);
        }}
      >
        اعتماد {reps} تكرار في جولتي الآن ←
      </button>
    </div>
  );
}
