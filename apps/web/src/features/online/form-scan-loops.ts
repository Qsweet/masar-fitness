"use client";

import {
  createFormScanSession,
  finalizeFormScan,
  processFormFrame,
  type FemaleStage,
  type FormRepAnalysis,
  type FormScanExerciseId,
  type FormScanReport,
  type FormScanSessionState,
  type LiveFormTelemetry,
  type OnlineGender,
} from "@masar/domain";
import { createArabicVoiceDirector, type ArabicVoiceDirector } from "./body-scan-voice";
import {
  createPoseDetector,
  drawPoseOverlay,
  listVideoInputDevices,
  openCameraStream,
  type PoseDetectorHandle,
  type VideoInputDevice,
} from "./form-scan-vision";

const TARGET_FRAME_INTERVAL_MS = 33;
const VIDEO_READY_STATE_DATA = 2;
const MS_PER_SEC = 1000;
const PERCENT_MAX = 100;
const PERCENT_IN_PROGRESS_MAX = 99;

export interface ScanRuntime {
  stream: MediaStream | null;
  detector: PoseDetectorHandle | null;
  voice: ArabicVoiceDirector | null;
  session: FormScanSessionState | null;
  raf: number | null;
  lastFrameTs: number;
  uploadUrl: string | null;
}

export function createScanRuntime(): ScanRuntime {
  return {
    stream: null,
    detector: null,
    voice: null,
    session: null,
    raf: null,
    lastFrameTs: 0,
    uploadUrl: null,
  };
}

export function stopScanRuntime(runtime: ScanRuntime, video: HTMLVideoElement | null): void {
  if (runtime.raf !== null) {
    cancelAnimationFrame(runtime.raf);
    runtime.raf = null;
  }
  runtime.voice?.stop();
  runtime.stream?.getTracks().forEach((track) => {
    track.stop();
  });
  runtime.stream = null;
  if (video) {
    video.pause();
    video.srcObject = null;
  }
}

export function disposeScanRuntime(runtime: ScanRuntime, video: HTMLVideoElement | null): void {
  stopScanRuntime(runtime, video);
  if (runtime.uploadUrl) {
    URL.revokeObjectURL(runtime.uploadUrl);
    runtime.uploadUrl = null;
  }
  runtime.detector?.close();
  runtime.detector = null;
}

export async function ensureRuntimeDetector(
  runtime: ScanRuntime,
  setLoading: (v: boolean) => void,
): Promise<PoseDetectorHandle> {
  if (runtime.detector) return runtime.detector;
  setLoading(true);
  try {
    const detector = await createPoseDetector();
    runtime.detector = detector;
    return detector;
  } finally {
    setLoading(false);
  }
}

export function runCameraLoop(params: {
  runtime: ScanRuntime;
  video: HTMLVideoElement;
  canvas: HTMLCanvasElement;
  detector: PoseDetectorHandle;
  mirrorNow: boolean;
  accentRgb: string;
  isGhostOn: () => boolean;
  onFrame: (next: LiveFormTelemetry, reps: readonly FormRepAnalysis[]) => void;
  onNoBody: () => void;
}) {
  const { runtime, video, canvas, detector } = params;
  const tick = () => {
    const s = runtime.session;
    if (!s || video.readyState < VIDEO_READY_STATE_DATA) {
      runtime.raf = requestAnimationFrame(tick);
      return;
    }
    const now = performance.now();
    if (now - runtime.lastFrameTs >= TARGET_FRAME_INTERVAL_MS) {
      const monoTs = Math.max(now, runtime.lastFrameTs + 1);
      runtime.lastFrameTs = monoTs;
      const detected = detector.detectForVideo(video, monoTs);
      drawPoseOverlay(canvas, video, detected?.landmarks ?? null, {
        mirrored: params.mirrorNow,
        accentRgb: params.accentRgb,
        showGhost: params.isGhostOn(),
        ghostTimeMs: monoTs,
      });
      if (detected) {
        const prevReps = s.reps.length;
        const live = processFormFrame(s, monoTs, detected.landmarks, detected.worldLandmarks);
        params.onFrame(live, [...s.reps]);
        runtime.voice?.speak(live.voiceCueAr, s.reps.length > prevReps);
      } else {
        params.onNoBody();
      }
    }
    runtime.raf = requestAnimationFrame(tick);
  };
  runtime.raf = requestAnimationFrame(tick);
}

export function runUploadLoop(params: {
  runtime: ScanRuntime;
  video: HTMLVideoElement;
  canvas: HTMLCanvasElement;
  detector: PoseDetectorHandle;
  duration: number;
  accentRgb: string;
  onFrame: (next: LiveFormTelemetry, reps: readonly FormRepAnalysis[]) => void;
  onProgress: (pct: number) => void;
  onDone: (report: FormScanReport) => void;
}) {
  const { runtime, video, canvas, detector } = params;
  const step = () => {
    const s = runtime.session;
    if (!s) return;
    if (video.ended || video.paused) {
      params.onProgress(PERCENT_MAX);
      params.onDone(finalizeFormScan(s));
      return;
    }
    if (video.readyState >= VIDEO_READY_STATE_DATA) {
      const mediaTs = Math.max(video.currentTime * MS_PER_SEC, runtime.lastFrameTs + 1);
      runtime.lastFrameTs = mediaTs;
      const detected = detector.detectForVideo(video, mediaTs);
      drawPoseOverlay(canvas, video, detected?.landmarks ?? null, {
        mirrored: false,
        accentRgb: params.accentRgb,
      });
      if (detected) {
        params.onFrame(processFormFrame(s, mediaTs, detected.landmarks, detected.worldLandmarks), [
          ...s.reps,
        ]);
      }
      const pct = Math.round((video.currentTime / params.duration) * PERCENT_MAX);
      params.onProgress(Math.min(PERCENT_IN_PROGRESS_MAX, pct));
    }
    runtime.raf = requestAnimationFrame(step);
  };
  runtime.raf = requestAnimationFrame(step);
}

function cameraIntroText(gender: OnlineGender): string {
  return gender === "female"
    ? "جاهزين يا بطلة! خلك واضحة قدام الكاميرا وابدئي على مهلك"
    : "جاهزين يا بطل! خلك واضح قدام الكاميرا وابدأ على مهلك";
}

export async function startCameraSession(params: {
  runtime: ScanRuntime;
  video: HTMLVideoElement;
  canvas: HTMLCanvasElement;
  exerciseId: FormScanExerciseId;
  heightCm?: number | undefined;
  gender: OnlineGender;
  femaleStage: FemaleStage;
  deviceId?: string | undefined;
  facingMode: "user" | "environment";
  mirrored: boolean;
  accentRgb: string;
  isVoiceOn: () => boolean;
  isGhostOn: () => boolean;
  setLoading: (v: boolean) => void;
  onDevices: (list: VideoInputDevice[], activeId?: string) => void;
  onActive: () => void;
  onFrame: (next: LiveFormTelemetry, reps: readonly FormRepAnalysis[]) => void;
  onNoBody: () => void;
}): Promise<void> {
  params.runtime.voice = createArabicVoiceDirector(params.isVoiceOn, params.gender);
  params.runtime.voice.unlock();
  // 1. افتح الكاميرا أولاً ليظهر البث الحي فوراً للمشترك
  const stream = await openCameraStream({
    deviceId: params.deviceId,
    facingMode: params.facingMode,
  });
  params.runtime.stream = stream;
  const found = await listVideoInputDevices();
  params.onDevices(found, stream.getVideoTracks()[0]?.getSettings().deviceId);
  params.video.srcObject = stream;
  await params.video.play();
  params.onActive();
  params.runtime.voice.speak(cameraIntroText(params.gender), true);

  // 2. حمّل محرك الرؤية البيوميكانيكي بعد استقرار الكاميرا
  let detector: PoseDetectorHandle;
  try {
    detector = await ensureRuntimeDetector(params.runtime, params.setLoading);
  } catch {
    throw new Error("VISION_ENGINE_LOAD_FAILED");
  }
  params.runtime.session = createFormScanSession({
    exerciseId: params.exerciseId,
    heightCm: params.heightCm,
    femaleStage: params.femaleStage,
  });
  params.runtime.lastFrameTs = 0;
  runCameraLoop({
    runtime: params.runtime,
    video: params.video,
    canvas: params.canvas,
    detector,
    mirrorNow: params.facingMode === "user" && params.mirrored,
    accentRgb: params.accentRgb,
    isGhostOn: params.isGhostOn,
    onFrame: params.onFrame,
    onNoBody: params.onNoBody,
  });
}

export async function startUploadSession(params: {
  runtime: ScanRuntime;
  video: HTMLVideoElement;
  canvas: HTMLCanvasElement;
  file: File;
  exerciseId: FormScanExerciseId;
  heightCm?: number | undefined;
  femaleStage: FemaleStage;
  accentRgb: string;
  setLoading: (v: boolean) => void;
  onAnalyzing: () => void;
  onFrame: (next: LiveFormTelemetry, reps: readonly FormRepAnalysis[]) => void;
  onProgress: (pct: number) => void;
  onDone: (report: FormScanReport) => void;
}): Promise<void> {
  const detector = await ensureRuntimeDetector(params.runtime, params.setLoading);
  if (params.runtime.uploadUrl) URL.revokeObjectURL(params.runtime.uploadUrl);
  const url = URL.createObjectURL(params.file);
  params.runtime.uploadUrl = url;
  params.video.src = url;
  params.video.muted = true;
  params.video.playsInline = true;
  await new Promise<void>((resolve, reject) => {
    params.video.onloadedmetadata = () => {
      resolve();
    };
    params.video.onerror = () => {
      reject(new Error("VIDEO_LOAD_ERROR"));
    };
  });
  params.runtime.session = createFormScanSession({
    exerciseId: params.exerciseId,
    heightCm: params.heightCm,
    femaleStage: params.femaleStage,
  });
  params.runtime.lastFrameTs = 0;
  params.onAnalyzing();
  await params.video.play();
  runUploadLoop({
    runtime: params.runtime,
    video: params.video,
    canvas: params.canvas,
    detector,
    duration: Math.max(params.video.duration || 1, 1),
    accentRgb: params.accentRgb,
    onFrame: params.onFrame,
    onProgress: params.onProgress,
    onDone: params.onDone,
  });
}
