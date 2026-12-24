"use client";

import type { FormRepAnalysis, FormScanReport, LiveFormTelemetry } from "@masar/domain";
import { useEffect, useRef, useState, type RefObject } from "react";
import {
  createScanRuntime,
  disposeScanRuntime,
  stopScanRuntime,
  type ScanRuntime,
} from "./form-scan-loops";
import {
  finishLive,
  INITIAL_SCAN_TELEMETRY,
  runCameraStart,
  runUploadStart,
  savedFormScan,
  type EngineSetters,
  type FinishReport,
  type FormScanEngineOptions,
} from "./form-scan-session";
import { saveFormScanAction } from "@/server/online/scan-actions";
import { useLatestSave } from "./use-latest-save";
import { useWakeLock } from "./use-wake-lock";

function useEngineState() {
  const [engineLoading, setEngineLoading] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [analyzingUpload, setAnalyzingUpload] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [telemetry, setTelemetry] = useState<LiveFormTelemetry>(INITIAL_SCAN_TELEMETRY);
  const [completedReps, setCompletedReps] = useState<readonly FormRepAnalysis[]>([]);
  const [report, setReport] = useState<FormScanReport | null>(null);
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
  return {
    engineLoading,
    cameraActive,
    analyzingUpload,
    uploadProgress,
    errorMsg,
    telemetry,
    completedReps,
    report,
    set,
  };
}

/** آخر قيمة للخيار، تقرؤها حلقة الكاميرا الجارية. */
function useLiveRef(value: boolean): RefObject<boolean> {
  const ref = useRef(value);
  useEffect(() => {
    ref.current = value;
  }, [value]);
  return ref;
}

function useReportFinish(setReport: EngineSetters["setReport"]) {
  const reportSave = useLatestSave(saveFormScanAction);
  const finish: FinishReport = (report) => {
    setReport(report);
    if (report.totalReps > 0) reportSave.send(savedFormScan(report));
  };
  return { reportSave, finish };
}

export function useFormScanEngine(options: FormScanEngineOptions) {
  const { set, ...state } = useEngineState();
  const { reportSave, finish } = useReportFinish(set.setReport);
  const runtimeRef = useRef<ScanRuntime | null>(null);
  const voiceRef = useLiveRef(options.voiceOn);
  const ghostRef = useLiveRef(options.ghostOn);

  useWakeLock(state.cameraActive);
  useEffect(() => {
    const videoEl = options.videoRef.current;
    return () => {
      if (runtimeRef.current) disposeScanRuntime(runtimeRef.current, videoEl);
    };
  }, [options.videoRef]);

  const getRuntime = () => {
    runtimeRef.current ??= createScanRuntime();
    return runtimeRef.current;
  };
  const stopAll = () => {
    stopScanRuntime(getRuntime(), options.videoRef.current);
    set.setEngineLoading(false);
    set.setCameraActive(false);
    set.setAnalyzingUpload(false);
  };
  const resetResults = () => {
    reportSave.reset();
    set.setReport(null);
    set.setCompletedReps([]);
    set.setTelemetry(INITIAL_SCAN_TELEMETRY);
  };
  const resetAndStop = () => {
    resetResults();
    stopAll();
  };

  return {
    ...state,
    reportSave,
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
    handleVideoFile: (file: File) =>
      runUploadStart(options, getRuntime(), set, resetAndStop, finish, file),
    finishLiveScan: () => {
      finishLive(getRuntime(), stopAll, finish);
    },
  };
}
