"use client";

import {
  analyzeBodyAssessment,
  evaluateBodyFraming,
  type BodyAssessmentReport,
  type BodyScanView,
  type FemaleStage,
  type FramingCheckResult,
  type OnlineGender,
  type PosePoint,
} from "@masar/domain";
import {
  createArabicVoiceDirector,
  saveBodyAssessmentLocally,
  type ArabicVoiceDirector,
} from "./body-scan-voice";
import { saveBodyScanAction } from "@/server/online/scan-actions";
import {
  createPoseDetector,
  drawPoseOverlay,
  listVideoInputDevices,
  openCameraStream,
  type PoseDetectorHandle,
  type VideoInputDevice,
} from "./form-scan-vision";

const FRAME_INTERVAL_MS = 50;
const READY_HOLD_MS = 2200;
const READY_VIDEO_DATA = 2;
const COUNTDOWN_SECONDS = 3;
const MS_PER_SEC = 1000;

export interface BodyScanRuntime {
  stream: MediaStream | null;
  detector: PoseDetectorHandle | null;
  voice: ArabicVoiceDirector | null;
  raf: number | null;
  lastTs: number;
  readySinceMs: number | null;
  activeView: BodyScanView;
  frontCapture: readonly PosePoint[] | null;
  latestPose: readonly PosePoint[] | null;
}

export function createBodyScanRuntime(): BodyScanRuntime {
  return {
    stream: null,
    detector: null,
    voice: null,
    raf: null,
    lastTs: 0,
    readySinceMs: null,
    activeView: "front",
    frontCapture: null,
    latestPose: null,
  };
}

export function stopBodyScanRuntime(rt: BodyScanRuntime, video: HTMLVideoElement | null): void {
  if (rt.raf !== null) {
    cancelAnimationFrame(rt.raf);
    rt.raf = null;
  }
  rt.voice?.stop();
  rt.stream?.getTracks().forEach((t) => {
    t.stop();
  });
  rt.stream = null;
  if (video) {
    video.pause();
    video.srcObject = null;
  }
}

export function disposeBodyScanRuntime(rt: BodyScanRuntime, video: HTMLVideoElement | null): void {
  stopBodyScanRuntime(rt, video);
  rt.detector?.close();
  rt.detector = null;
}

export interface BodyScanLoopCallbacks {
  readonly onFraming: (check: FramingCheckResult, countdownSec: number | null) => void;
  readonly onViewChange: (view: BodyScanView) => void;
  readonly onComplete: (report: BodyAssessmentReport) => void;
}

export function commitCurrentBodyView(
  rt: BodyScanRuntime,
  video: HTMLVideoElement | null,
  gender: OnlineGender,
  femaleStage: FemaleStage,
  cb: BodyScanLoopCallbacks,
): boolean {
  if (!rt.latestPose) return false;
  if (rt.activeView === "front") {
    rt.frontCapture = rt.latestPose;
    rt.activeView = "side";
    rt.readySinceMs = null;
    cb.onViewChange("side");
    rt.voice?.speak("كفو! التقطنا الأمامية زين. الحين لف على جنبك عشان نشوف استقامة الظهر", true);
    return true;
  }
  const front = rt.frontCapture ?? rt.latestPose;
  const report = analyzeBodyAssessment({
    frontLandmarks: front,
    sideLandmarks: rt.latestPose,
    gender,
    femaleStage,
  });
  saveBodyAssessmentLocally(report);
  void saveBodyScanAction({
    overallScore: report.overallScore,
    postureGradeAr: report.postureGradeAr,
    shoulderToHipRatio: report.shoulderToHipRatio,
    topPriorityAr: report.musclePriorities[0]?.areaAr ?? "التناسق العضلي العام",
    capturedAtIso: report.capturedAtIso,
  }).catch(() => {
    // تجاهل أخطاء المعاينة غير المسجلة
  });
  rt.voice?.speak("يعطيك العافية يا بطل! خلصنا تقييم جسمك وتناسقك — شوف تقريرك الحين", true);
  stopBodyScanRuntime(rt, video);
  cb.onComplete(report);
  return true;
}

function processBodyTick(
  params: {
    rt: BodyScanRuntime;
    video: HTMLVideoElement;
    canvas: HTMLCanvasElement;
    detector: PoseDetectorHandle;
    mirrored: boolean;
    accentRgb: string;
    gender: OnlineGender;
    femaleStage: FemaleStage;
    cb: BodyScanLoopCallbacks;
  },
  now: number,
): boolean {
  const { rt, video, canvas, detector, cb } = params;
  const monoTs = Math.max(now, rt.lastTs + 1);
  rt.lastTs = monoTs;
  const detected = detector.detectForVideo(video, monoTs);
  const pose = detected?.landmarks ?? null;
  rt.latestPose = pose;
  drawPoseOverlay(canvas, video, pose, { mirrored: params.mirrored, accentRgb: params.accentRgb });

  const framing = evaluateBodyFraming(pose, rt.activeView, params.mirrored);
  if (!framing.ready) {
    rt.readySinceMs = null;
    cb.onFraming(framing, null);
    rt.voice?.speak(framing.voiceAr);
    return true;
  }
  rt.readySinceMs ??= now;
  const elapsed = now - rt.readySinceMs;
  const remaining = Math.max(1, Math.ceil((READY_HOLD_MS - elapsed) / MS_PER_SEC));
  cb.onFraming(framing, Math.min(COUNTDOWN_SECONDS, remaining));
  rt.voice?.speak(framing.voiceAr);
  if (elapsed >= READY_HOLD_MS) {
    commitCurrentBodyView(rt, video, params.gender, params.femaleStage, cb);
    return rt.stream !== null;
  }
  return true;
}

function runBodyScanLoop(params: {
  rt: BodyScanRuntime;
  video: HTMLVideoElement;
  canvas: HTMLCanvasElement;
  detector: PoseDetectorHandle;
  mirrored: boolean;
  accentRgb: string;
  gender: OnlineGender;
  femaleStage: FemaleStage;
  cb: BodyScanLoopCallbacks;
}) {
  const { rt, video } = params;
  const tick = () => {
    if (video.readyState < READY_VIDEO_DATA) {
      rt.raf = requestAnimationFrame(tick);
      return;
    }
    const now = performance.now();
    if (now - rt.lastTs >= FRAME_INTERVAL_MS && !processBodyTick(params, now)) return;
    rt.raf = requestAnimationFrame(tick);
  };
  rt.raf = requestAnimationFrame(tick);
}

export async function startBodyScanCamera(params: {
  rt: BodyScanRuntime;
  video: HTMLVideoElement;
  canvas: HTMLCanvasElement;
  deviceId?: string | undefined;
  facingMode: "user" | "environment";
  mirrored: boolean;
  accentRgb: string;
  gender: OnlineGender;
  femaleStage: FemaleStage;
  isVoiceOn: () => boolean;
  setLoading: (v: boolean) => void;
  onDevices: (list: VideoInputDevice[], activeId?: string) => void;
  onActive: () => void;
  cb: BodyScanLoopCallbacks;
}): Promise<void> {
  params.rt.voice = createArabicVoiceDirector(params.isVoiceOn, params.gender);
  params.rt.voice.unlock();
  const stream = await openCameraStream({
    deviceId: params.deviceId,
    facingMode: params.facingMode,
  });
  params.rt.stream = stream;
  const found = await listVideoInputDevices();
  params.onDevices(found, stream.getVideoTracks()[0]?.getSettings().deviceId);
  params.video.srcObject = stream;
  await params.video.play();
  params.onActive();
  const greeting =
    params.gender === "female"
      ? "حياك الله يا بطلة! ارجعي خطوتين للخلف عشان أشوف كامل جسمك زين"
      : "حياك الله يا بطل! ارجع خطوتين للخلف عشان أشوف كامل جسمك زين";
  params.rt.voice.speak(greeting, true);

  if (!params.rt.detector) {
    params.setLoading(true);
    try {
      params.rt.detector = await createPoseDetector();
    } catch {
      throw new Error("VISION_ENGINE_LOAD_FAILED");
    } finally {
      params.setLoading(false);
    }
  }
  params.rt.activeView = "front";
  params.rt.frontCapture = null;
  params.rt.readySinceMs = null;
  params.rt.lastTs = 0;
  params.cb.onViewChange("front");

  runBodyScanLoop({
    rt: params.rt,
    video: params.video,
    canvas: params.canvas,
    detector: params.rt.detector,
    mirrored: params.facingMode === "user" && params.mirrored,
    accentRgb: params.accentRgb,
    gender: params.gender,
    femaleStage: params.femaleStage,
    cb: params.cb,
  });
}
