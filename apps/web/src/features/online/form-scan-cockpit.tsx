"use client";

import {
  getFormExerciseSpec,
  type FemaleStage,
  type FormExerciseSpec,
  type FormScanExerciseId,
  type OnlineGender,
} from "@masar/domain";
import { useRef, useState, type CSSProperties, type RefObject } from "react";
import { createArabicVoiceDirector } from "./body-scan-voice";
import {
  ApplyRepsBar,
  IdleStageOverlay,
  ScanFeedbackBars,
  ViewportShell,
} from "./form-scan-cockpit-parts";
import { FormScanHero, TelemetryHud, type ScanSourceMode } from "./form-scan-parts";
import { FormScanReportView } from "./form-scan-report";
import { ScanToolbar } from "./form-scan-toolbar";
import type { VideoInputDevice } from "./form-scan-vision";
import { ScanSaveFailure } from "./scan-save-failure";
import { useFormScanEngine } from "./use-form-scan";
import styles from "./form-scan-cockpit.module.css";

function accentRgbForGender(gender: OnlineGender): string {
  return gender === "female" ? "232, 180, 146" : "245, 197, 24";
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

function previewCoachVoice(gender: OnlineGender) {
  const preview = createArabicVoiceDirector(() => true, gender);
  preview.unlock();
  preview.speak(
    gender === "female"
      ? "صوت المدرب الذكي مفعّل، جاهزين يا بطلة"
      : "صوت المدرب الذكي مفعّل، جاهزين يا بطل",
    true,
  );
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
        if (next) previewCoachVoice(gender);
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

type CockpitConfig = ReturnType<typeof useCockpitConfig>;
type CockpitEngine = ReturnType<typeof useFormScanEngine>;

function useCockpitEngine(params: {
  readonly cfg: CockpitConfig;
  readonly videoRef: RefObject<HTMLVideoElement | null>;
  readonly canvasRef: RefObject<HTMLCanvasElement | null>;
  readonly gender: OnlineGender;
  readonly femaleStage: FemaleStage;
  readonly heightCm: number | undefined;
  readonly accentRgb: string;
}) {
  const { cfg } = params;
  return useFormScanEngine({
    videoRef: params.videoRef,
    canvasRef: params.canvasRef,
    exerciseId: cfg.exerciseId,
    heightCm: params.heightCm,
    gender: params.gender,
    femaleStage: params.femaleStage,
    voiceOn: cfg.voiceOn,
    ghostOn: cfg.ghostOn,
    facingMode: cfg.facingMode,
    mirrored: cfg.mirrored,
    selectedDeviceId: cfg.selectedDeviceId,
    accentRgb: params.accentRgb,
    onDevices: (found, activeId) => {
      cfg.setDevices(found);
      if (activeId) cfg.setSelectedDeviceId(activeId);
    },
  });
}

function CockpitStage({
  cfg,
  engine,
  gender,
  activeExercise,
  videoRef,
  canvasRef,
}: {
  readonly cfg: CockpitConfig;
  readonly engine: CockpitEngine;
  readonly gender: OnlineGender;
  readonly activeExercise: FormExerciseSpec;
  readonly videoRef: RefObject<HTMLVideoElement | null>;
  readonly canvasRef: RefObject<HTMLCanvasElement | null>;
}) {
  const isRunning = engine.cameraActive || engine.analyzingUpload;
  const isMirrored = cfg.mode === "camera" && cfg.facingMode === "user" && cfg.mirrored;

  return (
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
  const engine = useCockpitEngine({
    cfg,
    videoRef,
    canvasRef,
    gender,
    femaleStage,
    heightCm,
    accentRgb,
  });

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
      <CockpitStage
        cfg={cfg}
        engine={engine}
        gender={gender}
        activeExercise={activeExercise}
        videoRef={videoRef}
        canvasRef={canvasRef}
      />
      <ApplyRepsBar reps={engine.telemetry.repsCompleted} onApplyReps={onApplyReps} />
      {engine.report && <ScanSaveFailure save={engine.reportSave} />}
      {engine.report && <FormScanReportView report={engine.report} onReset={engine.resetResults} />}
    </div>
  );
}
