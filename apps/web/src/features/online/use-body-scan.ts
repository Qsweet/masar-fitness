"use client";

import type {
  BodyAssessmentReport,
  BodyScanView,
  FemaleStage,
  FramingCheckResult,
  OnlineGender,
} from "@masar/domain";
import { useEffect, useRef, useState, type RefObject } from "react";
import { saveBodyScanAction } from "@/server/online/scan-actions";
import {
  commitCurrentBodyView,
  createBodyScanRuntime,
  disposeBodyScanRuntime,
  savedBodyScan,
  startBodyScanCamera,
  stopBodyScanRuntime,
  type BodyScanRuntime,
} from "./body-scan-runner";
import { loadSavedBodyAssessment } from "./body-scan-voice";
import type { VideoInputDevice } from "./form-scan-vision";
import { useLatestSave } from "./use-latest-save";

const INITIAL_FRAMING: FramingCheckResult = {
  ready: false,
  code: "no_body",
  cueAr: "اضغط «ابدأ تقييم الجسم بالصوت الذكي» وسيرشدك النظام خطوة بخطوة",
  voiceAr: "",
};

function formatScanError(err: unknown): { isVision: boolean; message: string } {
  const isVision = err instanceof Error && err.message === "VISION_ENGINE_LOAD_FAILED";
  return {
    isVision,
    message: isVision
      ? "الكاميرا متصلة، لكن تعذّر تحميل محرك الـ 33 نقطة — تأكد من اتصال الإنترنت."
      : "تعذّر فتح الكاميرا — تأكد من منح صلاحية الكاميرا في المتصفح.",
  };
}

interface BodyScanParams {
  videoRef: RefObject<HTMLVideoElement | null>;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  gender: OnlineGender;
  femaleStage: FemaleStage;
  accentRgb: string;
}

function useBodyScanState() {
  const [cameraActive, setCameraActive] = useState(false);
  const [loading, setLoading] = useState(false);
  const [view, setView] = useState<BodyScanView>("front");
  const [voiceOn, setVoiceOn] = useState(true);
  const [facingMode, setFacingMode] = useState<"user" | "environment">("user");
  const [devices, setDevices] = useState<VideoInputDevice[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState("");
  const [framing, setFraming] = useState<FramingCheckResult>(INITIAL_FRAMING);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [report, setReport] = useState<BodyAssessmentReport | null>(() =>
    loadSavedBodyAssessment(),
  );
  return {
    cameraActive,
    setCameraActive,
    loading,
    setLoading,
    view,
    setView,
    voiceOn,
    setVoiceOn,
    facingMode,
    setFacingMode,
    devices,
    setDevices,
    selectedDeviceId,
    setSelectedDeviceId,
    framing,
    setFraming,
    countdown,
    setCountdown,
    errorMsg,
    setErrorMsg,
    report,
    setReport,
  };
}

type BodyScanState = ReturnType<typeof useBodyScanState>;

function createBodyScanCallbacks(
  s: BodyScanState,
  save: (scan: ReturnType<typeof savedBodyScan>) => void,
) {
  return {
    onFraming: (next: FramingCheckResult, cd: number | null) => {
      s.setFraming(next);
      s.setCountdown(cd);
    },
    onViewChange: (nextView: BodyScanView) => {
      s.setView(nextView);
      s.setCountdown(null);
    },
    onComplete: (rep: BodyAssessmentReport) => {
      s.setCameraActive(false);
      s.setReport(rep);
      s.setCountdown(null);
      save(savedBodyScan(rep));
    },
  };
}

async function startBodyScan(
  ctx: {
    params: BodyScanParams;
    s: BodyScanState;
    getRt: () => BodyScanRuntime;
    isVoiceOn: () => boolean;
    cb: ReturnType<typeof createBodyScanCallbacks>;
  },
  overrideDev?: string,
  overrideFacing?: "user" | "environment",
) {
  const { params, s, getRt } = ctx;
  const video = params.videoRef.current;
  const canvas = params.canvasRef.current;
  if (!video || !canvas) return;
  const targetFacing = overrideFacing ?? s.facingMode;
  s.setErrorMsg(null);
  s.setReport(null);
  stopBodyScanRuntime(getRt(), video);
  try {
    await startBodyScanCamera({
      rt: getRt(),
      video,
      canvas,
      deviceId: overrideDev ?? (s.selectedDeviceId || undefined),
      facingMode: targetFacing,
      mirrored: targetFacing === "user",
      accentRgb: params.accentRgb,
      gender: params.gender,
      femaleStage: params.femaleStage,
      isVoiceOn: ctx.isVoiceOn,
      setLoading: s.setLoading,
      onDevices: (list, id) => {
        s.setDevices(list);
        if (id) s.setSelectedDeviceId(id);
      },
      onActive: () => {
        s.setCameraActive(true);
      },
      cb: ctx.cb,
    });
  } catch (err) {
    const info = formatScanError(err);
    s.setErrorMsg(info.message);
    if (!info.isVision) {
      stopBodyScanRuntime(getRt(), video);
      s.setCameraActive(false);
    }
  }
}

export function useBodyScanController(params: BodyScanParams) {
  const s = useBodyScanState();
  const rtRef = useRef<BodyScanRuntime | null>(null);
  const voiceOnRef = useRef(true);
  const { voiceOn } = s;
  const reportSave = useLatestSave(saveBodyScanAction);

  useEffect(() => {
    voiceOnRef.current = voiceOn;
  }, [voiceOn]);
  useEffect(() => {
    const v = params.videoRef.current;
    return () => {
      if (rtRef.current) disposeBodyScanRuntime(rtRef.current, v);
    };
  }, [params.videoRef]);

  const getRt = () => {
    rtRef.current ??= createBodyScanRuntime();
    return rtRef.current;
  };
  const cb = createBodyScanCallbacks(s, reportSave.send);
  const isVoiceOn = () => voiceOnRef.current;
  return {
    cameraActive: s.cameraActive,
    loading: s.loading,
    view: s.view,
    voiceOn,
    setVoiceOn: s.setVoiceOn,
    facingMode: s.facingMode,
    setFacingMode: s.setFacingMode,
    devices: s.devices,
    selectedDeviceId: s.selectedDeviceId,
    setSelectedDeviceId: s.setSelectedDeviceId,
    framing: s.framing,
    countdown: s.countdown,
    errorMsg: s.errorMsg,
    report: s.report,
    setReport: s.setReport,
    reportSave,
    start: (overrideDev?: string, overrideFacing?: "user" | "environment") => {
      reportSave.reset();
      return startBodyScan({ params, s, getRt, isVoiceOn, cb }, overrideDev, overrideFacing);
    },
    stop: () => {
      stopBodyScanRuntime(getRt(), params.videoRef.current);
      s.setLoading(false);
      s.setCameraActive(false);
    },
    captureNow: () => {
      commitCurrentBodyView(
        getRt(),
        params.videoRef.current,
        params.gender,
        params.femaleStage,
        cb,
      );
    },
  };
}
