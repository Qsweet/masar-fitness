"use client";

import type { FemaleStage, OnlineGender } from "@masar/domain";
import { useRef, type RefObject } from "react";
import {
  BodyScanEmptyStage,
  BodyScanHeroCard,
  BodyScanSideGuide,
  BodyScanToolbar,
} from "./body-scan-cockpit-parts";
import { BodyScanReportView } from "./body-scan-report";
import { createArabicVoiceDirector } from "./body-scan-voice";
import { ScanSaveFailure } from "./scan-save-failure";
import { useBodyScanController } from "./use-body-scan";
import styles from "./form-scan-cockpit.module.css";

type BodyScanController = ReturnType<typeof useBodyScanController>;

function previewCoachVoice(gender: OnlineGender) {
  const preview = createArabicVoiceDirector(() => true, gender);
  preview.unlock();
  preview.speak(
    gender === "female"
      ? "صوت المدرب الذكي مفعّل، جاهزين للتقييم يا بطلة"
      : "صوت المدرب الذكي مفعّل، جاهزين للتقييم يا بطل",
    true,
  );
}

function BodyScanStageToolbar({ c }: { readonly c: BodyScanController }) {
  return (
    <BodyScanToolbar
      cameraActive={c.cameraActive}
      loading={c.loading}
      view={c.view}
      facingMode={c.facingMode}
      devices={c.devices}
      selectedDeviceId={c.selectedDeviceId}
      onStart={() => {
        void c.start();
      }}
      onCapture={c.captureNow}
      onStop={c.stop}
      onSwitchFacing={() => {
        const next = c.facingMode === "user" ? "environment" : "user";
        c.setFacingMode(next);
        c.setSelectedDeviceId("");
        if (c.cameraActive) void c.start("", next);
      }}
      onSelectDevice={(id) => {
        c.setSelectedDeviceId(id);
        if (c.cameraActive) void c.start(id, c.facingMode);
      }}
    />
  );
}

function BodyScanStage({
  c,
  gender,
  videoRef,
  canvasRef,
}: {
  readonly c: BodyScanController;
  readonly gender: OnlineGender;
  readonly videoRef: RefObject<HTMLVideoElement | null>;
  readonly canvasRef: RefObject<HTMLCanvasElement | null>;
}) {
  return (
    <div className={styles.stageGrid}>
      <div className={styles.viewportCard}>
        <div className={styles.stageFrame}>
          <video
            ref={videoRef}
            playsInline
            muted
            className={styles.video}
            data-mirrored={c.facingMode === "user" ? "true" : "false"}
          />
          <canvas ref={canvasRef} className={styles.canvas} aria-hidden="true" />
          {!c.cameraActive && <BodyScanEmptyStage loading={c.loading} />}
        </div>
        <div className={styles.cueBanner} aria-live="polite">
          <p className={styles.cueText}>{c.framing.cueAr}</p>
          <span className={styles.phaseBadge}>
            {c.view === "front" ? "اللقطة الأمامية" : "اللقطة الجانبية 90°"}
          </span>
        </div>
        {c.errorMsg && (
          <p className={styles.errorBox} role="alert">
            {c.errorMsg}
          </p>
        )}
        <BodyScanStageToolbar c={c} />
      </div>
      <BodyScanSideGuide
        view={c.view}
        framing={c.framing}
        countdown={c.countdown}
        voiceOn={c.voiceOn}
        cameraActive={c.cameraActive}
        onToggleVoice={() => {
          const next = !c.voiceOn;
          c.setVoiceOn(next);
          if (next) previewCoachVoice(gender);
        }}
      />
    </div>
  );
}

export function BodyScanCockpit({
  gender,
  femaleStage,
  accentRgb,
  onGoToWorkoutScan,
}: {
  readonly gender: OnlineGender;
  readonly femaleStage: FemaleStage;
  readonly accentRgb: string;
  readonly onGoToWorkoutScan: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const c = useBodyScanController({ videoRef, canvasRef, gender, femaleStage, accentRgb });

  return (
    <div className={styles.shell}>
      <BodyScanHeroCard view={c.view} hasReport={c.report !== null} />
      {c.report && <ScanSaveFailure save={c.reportSave} />}
      {c.report ? (
        <BodyScanReportView
          report={c.report}
          onRetake={() => {
            c.setReport(null);
            void c.start();
          }}
          onGoToWorkoutScan={onGoToWorkoutScan}
        />
      ) : (
        <BodyScanStage c={c} gender={gender} videoRef={videoRef} canvasRef={canvasRef} />
      )}
    </div>
  );
}
