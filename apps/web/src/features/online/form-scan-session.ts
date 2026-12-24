import {
  finalizeFormScan,
  type FemaleStage,
  type FormRepAnalysis,
  type FormScanExerciseId,
  type FormScanReport,
  type LiveFormTelemetry,
  type OnlineGender,
} from "@masar/domain";
import type { Dispatch, RefObject, SetStateAction } from "react";
import type { SavedFormScan } from "@/server/online/profile-reader";
import { startCameraSession, startUploadSession, type ScanRuntime } from "./form-scan-loops";
import type { VideoInputDevice } from "./form-scan-vision";

/** تشغيل جلسة تحليل الأداء (كاميرا أو ملف) وما تحدّثه في الواجهة؛ الحالة نفسها في `use-form-scan.ts`. */
export const INITIAL_SCAN_TELEMETRY: LiveFormTelemetry = {
  phase: "ready",
  primaryAngleDeg: null,
  torsoLeanDeg: null,
  symmetryTiltDeg: null,
  instantSpeedMs: 0,
  repsCompleted: 0,
  cueAr: "اضغط «تشغيل الكاميرا» وسيرشدك المدرب الذكي صوتياً وبصرياً",
  voiceCueAr: "",
  depthStatusAr: "بانتظار الكاميرا",
  postureStatusAr: "بانتظار الكاميرا",
  bodyDetected: false,
};

export interface FormScanEngineOptions {
  readonly videoRef: RefObject<HTMLVideoElement | null>;
  readonly canvasRef: RefObject<HTMLCanvasElement | null>;
  readonly exerciseId: FormScanExerciseId;
  readonly heightCm?: number | undefined;
  readonly gender: OnlineGender;
  readonly femaleStage: FemaleStage;
  readonly voiceOn: boolean;
  readonly ghostOn: boolean;
  readonly facingMode: "user" | "environment";
  readonly mirrored: boolean;
  readonly selectedDeviceId: string;
  readonly accentRgb: string;
  readonly onDevices: (list: VideoInputDevice[], activeId?: string) => void;
}

export interface EngineSetters {
  setEngineLoading: Dispatch<SetStateAction<boolean>>;
  setCameraActive: Dispatch<SetStateAction<boolean>>;
  setAnalyzingUpload: Dispatch<SetStateAction<boolean>>;
  setUploadProgress: Dispatch<SetStateAction<number>>;
  setErrorMsg: Dispatch<SetStateAction<string | null>>;
  setTelemetry: Dispatch<SetStateAction<LiveFormTelemetry>>;
  setCompletedReps: Dispatch<SetStateAction<readonly FormRepAnalysis[]>>;
  setReport: Dispatch<SetStateAction<FormScanReport | null>>;
}

/** يعرض التقرير ويحفظه. */
export type FinishReport = (report: FormScanReport) => void;

function noBodyTelemetry(prev: LiveFormTelemetry): LiveFormTelemetry {
  return {
    ...prev,
    primaryAngleDeg: null,
    torsoLeanDeg: null,
    symmetryTiltDeg: null,
    depthStatusAr: "خارج الكادر",
    postureStatusAr: "خارج الكادر",
    bodyDetected: false,
    cueAr: "اجعل كامل جسمك ظاهراً داخل إطار الكاميرا عشان أتابعك زين",
  };
}

export async function runCameraStart(
  options: FormScanEngineOptions,
  runtime: ScanRuntime,
  set: EngineSetters,
  resetAndStop: () => void,
  isVoiceOn: () => boolean,
  isGhostOn: () => boolean,
  overrideDeviceId?: string,
  overrideFacing?: "user" | "environment",
) {
  const video = options.videoRef.current;
  const canvas = options.canvasRef.current;
  if (!video || !canvas) return;
  set.setErrorMsg(null);
  resetAndStop();
  try {
    await startCameraSession({
      runtime,
      video,
      canvas,
      exerciseId: options.exerciseId,
      heightCm: options.heightCm,
      gender: options.gender,
      femaleStage: options.femaleStage,
      deviceId: overrideDeviceId ?? (options.selectedDeviceId || undefined),
      facingMode: overrideFacing ?? options.facingMode,
      mirrored: options.mirrored,
      accentRgb: options.accentRgb,
      isVoiceOn,
      isGhostOn,
      setLoading: set.setEngineLoading,
      onDevices: options.onDevices,
      onActive: () => {
        set.setCameraActive(true);
      },
      onFrame: (next, reps) => {
        set.setTelemetry(next);
        set.setCompletedReps(reps);
      },
      onNoBody: () => {
        set.setTelemetry(noBodyTelemetry);
      },
    });
  } catch (err) {
    const isVisionFail = err instanceof Error && err.message === "VISION_ENGINE_LOAD_FAILED";
    if (isVisionFail) {
      set.setErrorMsg(
        "الكاميرا متصلة، لكن تعذّر تحميل محرك الذكاء الاصطناعي (33 نقطة) — تأكد من اتصال الإنترنت ثم أعد المحاولة.",
      );
      return;
    }
    set.setErrorMsg(
      "تعذّر فتح الكاميرا — تأكد من عدم استخدامها في تطبيق آخر أو منح صلاحية الكاميرا في المتصفح.",
    );
    resetAndStop();
  }
}

/** ما يُحفظ في الحساب من تقرير الأداء. */
export function savedFormScan(report: FormScanReport): SavedFormScan {
  return {
    exerciseNameAr: report.exerciseNameAr,
    averageScore: report.averageScore,
    totalReps: report.totalReps,
    peakSpeedDropPct: report.peakSpeedDropPct,
    capturedAtIso: new Date().toISOString(),
  };
}

export async function runUploadStart(
  options: FormScanEngineOptions,
  runtime: ScanRuntime,
  set: EngineSetters,
  resetAndStop: () => void,
  finish: FinishReport,
  file: File,
) {
  const video = options.videoRef.current;
  const canvas = options.canvasRef.current;
  if (!video || !canvas) return;
  set.setErrorMsg(null);
  resetAndStop();
  set.setUploadProgress(0);
  try {
    await startUploadSession({
      runtime,
      video,
      canvas,
      file,
      exerciseId: options.exerciseId,
      heightCm: options.heightCm,
      femaleStage: options.femaleStage,
      accentRgb: options.accentRgb,
      setLoading: set.setEngineLoading,
      onAnalyzing: () => {
        set.setAnalyzingUpload(true);
      },
      onFrame: (next, reps) => {
        set.setTelemetry(next);
        set.setCompletedReps(reps);
      },
      onProgress: set.setUploadProgress,
      onDone: (finalReport) => {
        set.setAnalyzingUpload(false);
        finish(finalReport);
      },
    });
  } catch {
    set.setErrorMsg("تعذّر قراءة ملف الفيديو — جرّب مقطع MP4 أو WebM قصير (10–30 ثانية).");
    resetAndStop();
  }
}

export function finishLive(runtime: ScanRuntime, stopAll: () => void, finish: FinishReport) {
  const s = runtime.session;
  stopAll();
  if (s) finish(finalizeFormScan(s));
}
