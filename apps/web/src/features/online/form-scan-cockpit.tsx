"use client";

import {
  getFormExerciseSpec,
  type FemaleStage,
  type FormScanExerciseId,
  type FormScanPhase,
  type OnlineGender,
} from "@masar/domain";
import { useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Icon } from "@/components/ui/icon";
import { createArabicVoiceDirector } from "./body-scan-voice";
import { FormScanHero, TelemetryHud, type ScanSourceMode } from "./form-scan-parts";
import { FormScanReportView } from "./form-scan-report";
import { ScanToolbar } from "./form-scan-toolbar";
import type { VideoInputDevice } from "./form-scan-vision";
import { useFormScanEngine } from "./use-form-scan";
import styles from "./form-scan-cockpit.module.css";

const PHASE_LABELS: Record<FormScanPhase, string> = {
  ready: "جاهز للبدء",
  descending: "مرحلة النزول",
  bottom: "أقصى مدى",
  ascending: "مرحلة الصعود",
  lockout: "تكرار مكتمل ✓",
};

function accentRgbForGender(gender: OnlineGender): string {
  return gender === "female" ? "232, 180, 146" : "245, 197, 24";
}

function IdleStageOverlay({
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

function ScanFeedbackBars({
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

function ViewportShell({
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

function useCockpitConfig() {
  const [exerciseId, setExerciseId] = useState<FormScanExerciseId>("squat");
  const [mode, setMode] = useState<ScanSourceMode>("camera");
  const [facingMode, setFacingMode] = useState<"user" | "environment">("user");
  const [mirrored, setMirrored] = useState(true);
  const [voiceOn, setVoiceOn] = useState(true);
  const [ghostOn, setGhostOn] = useState(true);
  const [devices, setDevices] = useState<VideoInputDevice[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState("");
  return {
    exerciseId,
    setExerciseId,
    mode,
    setMode,
    facingMode,
    setFacingMode,
    mirrored,
    setMirrored,
    voiceOn,
    setVoiceOn,
    ghostOn,
    setGhostOn,
    devices,
    setDevices,
    selectedDeviceId,
    setSelectedDeviceId,
  };
}

function CockpitToolbar({
  cfg,
  engine,
  gender,
}: {
  readonly cfg: ReturnType<typeof useCockpitConfig>;
  readonly engine: ReturnType<typeof useFormScanEngine>;
  readonly gender: OnlineGender;
}) {
  return (
    <ScanToolbar
      mode={cfg.mode}
      cameraActive={engine.cameraActive}
      engineLoading={engine.engineLoading}
      analyzingUpload={engine.analyzingUpload}
      facingMode={cfg.facingMode}
      mirrored={cfg.mirrored}
      voiceOn={cfg.voiceOn}
      ghostOn={cfg.ghostOn}
      devices={cfg.devices}
      selectedDeviceId={cfg.selectedDeviceId}
      onStartCamera={() => {
        void engine.startLiveCamera();
      }}
      onFinishCamera={engine.finishLiveScan}
      onToggleGhost={() => {
        cfg.setGhostOn((v) => !v);
      }}
      onToggleVoice={() => {
        const next = !cfg.voiceOn;
        cfg.setVoiceOn(next);
        if (next) {
          const preview = createArabicVoiceDirector(() => true, gender);
          preview.unlock();
          preview.speak(
            gender === "female"
              ? "صوت المدرب الذكي مفعّل، جاهزين يا بطلة"
              : "صوت المدرب الذكي مفعّل، جاهزين يا بطل",
            true,
          );
        }
      }}
      onSwitchFacing={() => {
        const next = cfg.facingMode === "user" ? "environment" : "user";
        cfg.setFacingMode(next);
        cfg.setMirrored(next === "user");
        cfg.setSelectedDeviceId("");
        if (engine.cameraActive) void engine.startLiveCamera("", next);
      }}
      onToggleMirror={() => {
        cfg.setMirrored((v) => !v);
      }}
      onSelectDevice={(id) => {
        cfg.setSelectedDeviceId(id);
        if (engine.cameraActive) void engine.startLiveCamera(id, cfg.facingMode);
      }}
      onPickVideoFile={(file) => {
        void engine.handleVideoFile(file);
      }}
    />
  );
}

function ApplyRepsBar({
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

export function FormScanCockpit({
  gender = "male",
  femaleStage = "standard",
  heightCm,
  compact = false,
  onApplyReps,
}: {
  readonly gender?: OnlineGender;
  readonly femaleStage?: FemaleStage;
  readonly heightCm?: number | undefined;
  readonly compact?: boolean;
  readonly onApplyReps?: ((reps: number) => void) | undefined;
}) {
  const cfg = useCockpitConfig();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeExercise = getFormExerciseSpec(cfg.exerciseId);
  const accentRgb = accentRgbForGender(gender);
  const engine = useFormScanEngine({
    videoRef,
    canvasRef,
    exerciseId: cfg.exerciseId,
    heightCm,
    gender,
    femaleStage,
    voiceOn: cfg.voiceOn,
    ghostOn: cfg.ghostOn,
    facingMode: cfg.facingMode,
    mirrored: cfg.mirrored,
    selectedDeviceId: cfg.selectedDeviceId,
    accentRgb,
    onDevices: (found, activeId) => {
      cfg.setDevices(found);
      if (activeId) cfg.setSelectedDeviceId(activeId);
    },
  });
  const isRunning = engine.cameraActive || engine.analyzingUpload;
  const isMirrored = cfg.mode === "camera" && cfg.facingMode === "user" && cfg.mirrored;

  return (
    <div className={styles.shell} style={{ "--mo-accent-rgb": accentRgb } as CSSProperties}>
      <FormScanHero
        compact={compact}
        exerciseId={cfg.exerciseId}
        activeExercise={activeExercise}
        femaleStage={femaleStage}
        mode={cfg.mode}
        onSelectExercise={(id) => {
          engine.stopAll();
          cfg.setExerciseId(id);
          engine.resetResults();
        }}
        onSelectMode={(next) => {
          engine.stopAll();
          cfg.setMode(next);
        }}
      />
      <div className={styles.stageGrid}>
        <ViewportShell
          feedback={
            <ScanFeedbackBars
              cueAr={engine.telemetry.cueAr}
              phase={engine.telemetry.phase}
              analyzingUpload={engine.analyzingUpload}
              uploadProgress={engine.uploadProgress}
              errorMsg={engine.errorMsg}
            />
          }
          toolbar={<CockpitToolbar cfg={cfg} engine={engine} gender={gender} />}
        >
          <video
            ref={videoRef}
            playsInline
            muted
            className={styles.video}
            data-mirrored={isMirrored ? "true" : "false"}
          />
          <canvas ref={canvasRef} className={styles.canvas} aria-hidden="true" />
          {!isRunning && (
            <IdleStageOverlay
              engineLoading={engine.engineLoading}
              mode={cfg.mode}
              exerciseNameAr={activeExercise.nameAr}
            />
          )}
        </ViewportShell>
        <TelemetryHud
          activeExercise={activeExercise}
          isRunning={isRunning}
          telemetry={engine.telemetry}
          completedReps={engine.completedReps}
        />
      </div>
      <ApplyRepsBar reps={engine.telemetry.repsCompleted} onApplyReps={onApplyReps} />
      {engine.report && <FormScanReportView report={engine.report} onReset={engine.resetResults} />}
    </div>
  );
}
