"use client";

import {
  evaluateRppgBuffer,
  finalizeRppgReadiness,
  validateRoiLighting,
  type RgbSample,
  type RppgFinalReport,
  type RppgLiveSnapshot,
} from "@masar/domain";
import {
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from "react";
import { saveRppgScanAction } from "@/server/online/after-sales-actions";
import type { SavedRppgScan } from "@/server/online/profile-reader";
import { openCameraStream } from "./form-scan-vision";
import { useLatestSave } from "./use-latest-save";

const SAMPLE_INTERVAL_MS = 66;
const MAX_SAMPLE_GAP_MS = 250;
const TARGET_SAMPLES = 240;
const ROI_SIZE = 48;
const ROI_X_RATIO = 0.38;
const ROI_Y_RATIO = 0.22;
const ROI_W_RATIO = 0.24;
const ROI_H_RATIO = 0.16;
const RGBA_STEP = 4;

const INITIAL_LIVE: RppgLiveSnapshot = {
  samplesCount: 0,
  progressPct: 0,
  signalQuality: 0,
  bpm: null,
  statusAr: "اضغط «ابدأ فحص النبض والاستشفاء» وضع جبهتك داخل الإطار الذهبي لمدة 16 ثانية",
  waveform: [],
};

function readForeheadRgb(video: HTMLVideoElement, offscreen: HTMLCanvasElement): RgbSample | null {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (vw <= 0 || vh <= 0) return null;
  const ctx = offscreen.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(
    video,
    vw * ROI_X_RATIO,
    vh * ROI_Y_RATIO,
    vw * ROI_W_RATIO,
    vh * ROI_H_RATIO,
    0,
    0,
    ROI_SIZE,
    ROI_SIZE,
  );
  const data = ctx.getImageData(0, 0, ROI_SIZE, ROI_SIZE).data;
  let r = 0;
  let g = 0;
  let b = 0;
  const pixels = data.length / RGBA_STEP;
  for (let i = 0; i < data.length; i += RGBA_STEP) {
    r += data[i] ?? 0;
    g += data[i + 1] ?? 0;
    b += data[i + 2] ?? 0;
  }
  return { tMs: performance.now(), r: r / pixels, g: g / pixels, b: b / pixels };
}

function mapCameraErrorAr(err: unknown): string {
  if (err instanceof Error) {
    if (err.message === "CAMERA_UNSUPPORTED")
      return "المتصفح لا يدعم فتح الكاميرا على هذا الرابط (يتطلب HTTPS).";
    if (err.name === "NotAllowedError")
      return "تم رفض صلاحية الكاميرا — اسمح بالوصول من إعدادات المتصفح ثم أعد المحاولة.";
    if (err.name === "NotReadableError")
      return "الكاميرا مستخدمة حالياً في تطبيق آخر — أغلقه ثم أعد المحاولة.";
  }
  return "تعذّر فتح الكاميرا الأمامية — تأكد من توصيل الكاميرا ومنح الصلاحية.";
}

interface RppgRefs {
  stream: MediaStream | null;
  timer: number | null;
  samples: RgbSample[];
  lastRaw: RgbSample | null;
  runId: number;
}

function stopRppgRefs(rt: RppgRefs, video: HTMLVideoElement | null) {
  rt.runId += 1;
  if (rt.timer !== null) {
    window.clearInterval(rt.timer);
    rt.timer = null;
  }
  rt.stream?.getTracks().forEach((t) => {
    t.stop();
  });
  rt.stream = null;
  if (video) {
    video.pause();
    video.srcObject = null;
  }
}

interface RppgUi {
  readonly setActive: Dispatch<SetStateAction<boolean>>;
  readonly setStarting: Dispatch<SetStateAction<boolean>>;
  readonly setLive: Dispatch<SetStateAction<RppgLiveSnapshot>>;
  readonly setReport: Dispatch<SetStateAction<RppgFinalReport | null>>;
  readonly setErrorMsg: Dispatch<SetStateAction<string | null>>;
  readonly save: (scan: SavedRppgScan) => void;
  readonly stopScan: () => void;
}

function completeRppgScan(rt: RppgRefs, ui: RppgUi) {
  const finalReport = finalizeRppgReadiness(rt.samples);
  ui.stopScan();
  if (finalReport) {
    ui.setReport(finalReport);
    ui.save({
      bpm: finalReport.bpm,
      hrvMs: finalReport.rmssdMs,
      readinessLabelAr: finalReport.bandLabelAr,
      capturedAtIso: new Date().toISOString(),
    });
  } else
    ui.setErrorMsg(
      "لم تكن إشارة النبض واضحة بما يكفي — تأكد من إضاءة أمامية جيدة وثبات الجبهة داخل الإطار ثم أعد المحاولة.",
    );
}

function onRppgTick(
  rt: RppgRefs,
  videoRef: RefObject<HTMLVideoElement | null>,
  offscreen: HTMLCanvasElement,
  ui: RppgUi,
) {
  if (!videoRef.current) return;
  const sample = readForeheadRgb(videoRef.current, offscreen);
  if (!sample) return;
  const prevRaw = rt.lastRaw;
  rt.lastRaw = sample;
  const check = validateRoiLighting(sample, prevRaw);
  const lastAccepted = rt.samples[rt.samples.length - 1];
  const gapExceeded =
    lastAccepted !== undefined && sample.tMs - lastAccepted.tMs > MAX_SAMPLE_GAP_MS;
  if (!check.ok || gapExceeded) {
    rt.samples = [];
    ui.setLive({
      ...INITIAL_LIVE,
      statusAr: check.ok ? "أعدنا ضبط القياس بعد التوقف — اثبت بهدوء..." : check.reasonAr,
    });
    return;
  }
  rt.samples.push(sample);
  ui.setLive(evaluateRppgBuffer(rt.samples));
  if (rt.samples.length >= TARGET_SAMPLES) completeRppgScan(rt, ui);
}

async function runRppgStart(
  rt: RppgRefs,
  videoRef: RefObject<HTMLVideoElement | null>,
  ui: RppgUi,
) {
  const myRun = rt.runId;
  rt.samples = [];
  rt.lastRaw = null;
  const stream = await openCameraStream({ facingMode: "user" });
  if (rt.runId !== myRun || !videoRef.current) {
    stream.getTracks().forEach((t) => {
      t.stop();
    });
    return;
  }
  rt.stream = stream;
  videoRef.current.srcObject = stream;
  await videoRef.current.play();
  if (rt.runId !== myRun) {
    stopRppgRefs(rt, videoRef.current);
    return;
  }
  ui.setStarting(false);
  ui.setActive(true);
  const offscreen = document.createElement("canvas");
  offscreen.width = ROI_SIZE;
  offscreen.height = ROI_SIZE;
  rt.timer = window.setInterval(() => {
    onRppgTick(rt, videoRef, offscreen, ui);
  }, SAMPLE_INTERVAL_MS);
}

export function useRppgController(videoRef: RefObject<HTMLVideoElement | null>) {
  const [active, setActive] = useState(false);
  const [starting, setStarting] = useState(false);
  const [live, setLive] = useState<RppgLiveSnapshot>(INITIAL_LIVE);
  const [report, setReport] = useState<RppgFinalReport | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const reportSave = useLatestSave(saveRppgScanAction);
  const rtRef = useRef<RppgRefs>({
    stream: null,
    timer: null,
    samples: [],
    lastRaw: null,
    runId: 0,
  });

  const stopScan = () => {
    stopRppgRefs(rtRef.current, videoRef.current);
    setActive(false);
    setStarting(false);
  };

  useEffect(() => {
    const v = videoRef.current;
    const rt = rtRef.current;
    const onHidden = () => {
      if (document.hidden) stopRppgRefs(rt, v);
    };
    document.addEventListener("visibilitychange", onHidden);
    return () => {
      document.removeEventListener("visibilitychange", onHidden);
      stopRppgRefs(rt, v);
    };
  }, [videoRef]);

  const startScan = async () => {
    if (starting) return;
    stopScan();
    setStarting(true);
    setErrorMsg(null);
    setReport(null);
    reportSave.reset();
    setLive(INITIAL_LIVE);
    const save = reportSave.send;
    const ui: RppgUi = { setActive, setStarting, setLive, setReport, setErrorMsg, save, stopScan };
    try {
      await runRppgStart(rtRef.current, videoRef, ui);
    } catch (err) {
      setErrorMsg(mapCameraErrorAr(err));
      stopScan();
    }
  };

  return { active, starting, live, report, reportSave, errorMsg, startScan, stopScan };
}

export type RppgController = ReturnType<typeof useRppgController>;
