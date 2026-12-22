"use client";

import {
  finalizeFormScan,
  type FemaleStage,
  type FormRepAnalysis,
  type FormScanExerciseId,
  type FormScanReport,
  type LiveFormTelemetry,
  type OnlineGender,
} from "@masar/domain";
import {
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from "react";
import {
  createScanRuntime,
  disposeScanRuntime,
  startCameraSession,
  startUploadSession,
  stopScanRuntime,
  type ScanRuntime,
} from "./form-scan-loops";
import type { VideoInputDevice } from "./form-scan-vision";
import { saveFormScanAction } from "@/server/online/scan-actions";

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

function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || !("wakeLock" in navigator)) return;
    let sentinel: WakeLockSentinel | null = null;
    void navigator.wakeLock
      .request("screen")
      .then((lock) => {
        sentinel = lock;
      })
      .catch(() => {
        // ignore unsupported wake lock
      });
    return () => {
      void sentinel?.release();
    };
  }, [active]);
}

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

interface EngineSetters {
  setEngineLoading: Dispatch<SetStateAction<boolean>>;
  setCameraActive: Dispatch<SetStateAction<boolean>>;
  setAnalyzingUpload: Dispatch<SetStateAction<boolean>>;
  setUploadProgress: Dispatch<SetStateAction<number>>;
  setErrorMsg: Dispatch<SetStateAction<string | null>>;
  setTelemetry: Dispatch<SetStateAction<LiveFormTelemetry>>;
  setCompletedReps: Dispatch<SetStateAction<readonly FormRepAnalysis[]>>;
  setReport: Dispatch<SetStateAction<FormScanReport | null>>;
}

async function runCameraStart(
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
        set.setTelemetry((prev) => ({
          ...prev,
          primaryAngleDeg: null,
          torsoLeanDeg: null,
          symmetryTiltDeg: null,
          depthStatusAr: "خارج الكادر",
          postureStatusAr: "خارج الكادر",
          bodyDetected: false,
          cueAr: "اجعل كامل جسمك ظاهراً داخل إطار الكاميرا عشان أتابعك زين",
        }));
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

function persistFormReport(report: FormScanReport) {
  if (report.totalReps <= 0) return;
  void saveFormScanAction({
    exerciseNameAr: report.exerciseNameAr,
    averageScore: report.averageScore,
    totalReps: report.totalReps,
    peakSpeedDropPct: report.peakSpeedDropPct,
    capturedAtIso: new Date().toISOString(),
  }).catch(() => {
    // تجاهل أخطاء المعاينة
  });
}

async function runUploadStart(
  options: FormScanEngineOptions,
  runtime: ScanRuntime,
  set: EngineSetters,
  resetAndStop: () => void,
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
        set.setReport(finalReport);
        persistFormReport(finalReport);
      },
    });
  } catch {
    set.setErrorMsg("تعذّر قراءة ملف الفيديو — جرّب مقطع MP4 أو WebM قصير (10–30 ثانية).");
    resetAndStop();
  }
}

export function useFormScanEngine(options: FormScanEngineOptions) {
  const [engineLoading, setEngineLoading] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [analyzingUpload, setAnalyzingUpload] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [telemetry, setTelemetry] = useState<LiveFormTelemetry>(INITIAL_SCAN_TELEMETRY);
  const [completedReps, setCompletedReps] = useState<readonly FormRepAnalysis[]>([]);
  const [report, setReport] = useState<FormScanReport | null>(null);
  const runtimeRef = useRef<ScanRuntime | null>(null);
  const voiceRef = useRef(options.voiceOn);
  const ghostRef = useRef(options.ghostOn);

  useEffect(() => {
    voiceRef.current = options.voiceOn;
  }, [options.voiceOn]);
  useEffect(() => {
    ghostRef.current = options.ghostOn;
  }, [options.ghostOn]);
  useWakeLock(cameraActive);
  useEffect(() => {
    const videoEl = options.videoRef.current;
    return () => {
      if (runtimeRef.current) disposeScanRuntime(runtimeRef.current, videoEl);
    };
  }, [options.videoRef]);

  const set: EngineSetters = {
    setEngineLoading,
    setCameraActive,
    setAnalyzingUpload,
    setUploadProgress,
    setErrorMsg,
    setTelemetry,
    setCompletedReps,
    setReport,
  };
  const getRuntime = () => {
    runtimeRef.current ??= createScanRuntime();
    return runtimeRef.current;
  };
  const stopAll = () => {
    stopScanRuntime(getRuntime(), options.videoRef.current);
    setCameraActive(false);
    setAnalyzingUpload(false);
  };
  const resetResults = () => {
    setReport(null);
    setCompletedReps([]);
    setTelemetry(INITIAL_SCAN_TELEMETRY);
  };
  const resetAndStop = () => {
    resetResults();
    stopAll();
  };

  return {
    engineLoading,
    cameraActive,
    analyzingUpload,
    uploadProgress,
    errorMsg,
    telemetry,
    completedReps,
    report,
    resetResults,
    stopAll,
    startLiveCamera: (deviceId?: string, facing?: "user" | "environment") =>
      runCameraStart(
        options,
        getRuntime(),
        set,
        resetAndStop,
        () => voiceRef.current,
        () => ghostRef.current,
        deviceId,
        facing,
      ),
    handleVideoFile: (file: File) => runUploadStart(options, getRuntime(), set, resetAndStop, file),
    finishLiveScan: () => {
      const s = getRuntime().session;
      stopAll();
      if (s) {
        const rep = finalizeFormScan(s);
        setReport(rep);
        persistFormReport(rep);
      }
    },
  };
}
