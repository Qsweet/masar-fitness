// @vitest-environment jsdom
import type * as Domain from "@masar/domain";
import type { BodyAssessmentReport, FormScanReport, RppgFinalReport } from "@masar/domain";
import { act, createElement, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { alertText, button, cleanUp, press, show, uncaught } from "@/test/dom-kit";
import type * as BodyRunner from "./body-scan-runner";
import type * as FormLoops from "./form-scan-loops";
import type * as Vision from "./form-scan-vision";
import { saveText } from "./save-text";

/** EA-064: تقارير الفحص الثلاثة تُحفظ تلقائيًا؛ إخفاق ذلك يُعلَن ومعه إعادة. الكاميرا وحدها محاكاة. */
const PULSE_MS = 17_000;
const body = vi.fn();
const reps = vi.fn();
const pulse = vi.fn();
const bodyReport = {
  overallScore: 82,
  postureGradeAr: "قوام متوازن",
  shoulderToHipRatio: 1.2,
  capturedAtIso: "2026-12-24T09:00:00.000Z",
  summaryAr: "ملخص",
  bodyShapeNoteAr: "",
  musclePriorities: [],
  metrics: [],
} as unknown as BodyAssessmentReport;
const formReport = {
  exerciseNameAr: "سكوات",
  averageScore: 80,
  totalReps: 3,
  peakSpeedDropPct: 10,
  reps: [],
  wave: [],
  strengths: [],
  nextSessionTips: [],
} as unknown as FormScanReport;
const pulseReport = {
  bpm: 64,
  rmssdMs: 40,
  bandLabelAr: "جاهز",
  recommendationAr: "",
  signalQuality: 1,
  waveform: [],
} as unknown as RppgFinalReport;

vi.mock("@/server/online/scan-actions", () => ({
  saveBodyScanAction: body,
  saveFormScanAction: reps,
}));
vi.mock("@/server/online/after-sales-actions", () => ({ saveRppgScanAction: pulse }));
vi.mock("./body-scan-runner", async (load) => ({
  ...(await load<typeof BodyRunner>()),
  startBodyScanCamera: ({ cb }: { cb: BodyRunner.BodyScanLoopCallbacks }) => {
    cb.onComplete(bodyReport);
    return Promise.resolve();
  },
}));
vi.mock("./form-scan-loops", async (load) => ({
  ...(await load<typeof FormLoops>()),
  startUploadSession: ({ onDone }: { onDone: (report: FormScanReport) => void }) => {
    onDone(formReport);
    return Promise.resolve();
  },
}));
vi.mock("./form-scan-vision", async (load) => ({
  ...(await load<typeof Vision>()),
  openCameraStream: () => Promise.resolve({ getTracks: () => [] }),
}));
vi.mock("@masar/domain", async (load) => ({
  ...(await load<typeof Domain>()),
  validateRoiLighting: () => ({ ok: true }),
  finalizeRppgReadiness: () => pulseReport,
}));
const { BodyScanCockpit } = await import("./body-scan-cockpit");
const { useFormScanEngine } = await import("./use-form-scan");
const { ScanSaveFailure } = await import("./scan-save-failure");
const { RppgScanCockpit } = await import("./rppg-scan-cockpit");

function BodyScan() {
  const props = { gender: "male", femaleStage: "standard", accentRgb: "0, 0, 0" } as const;
  return createElement(BodyScanCockpit, { ...props, onGoToWorkoutScan: vi.fn() });
}
/** محرك تحليل الأداء برفع ملف؛ واجهته الكاملة تحتاج كاميرا. */
function FormScan() {
  const engine = useFormScanEngine({
    videoRef: { current: document.createElement("video") },
    canvasRef: { current: document.createElement("canvas") },
    exerciseId: "squat",
    gender: "male",
    femaleStage: "standard",
    facingMode: "user",
    selectedDeviceId: "",
    accentRgb: "0, 0, 0",
    voiceOn: false,
    ghostOn: false,
    mirrored: false,
    onDevices: vi.fn(),
  });
  const start = () => void engine.handleVideoFile(new File([], "clip.mp4"));
  return createElement(
    "div",
    null,
    createElement("button", { onClick: start }, "ابدأ"),
    engine.report && createElement(ScanSaveFailure, { save: engine.reportSave }),
  );
}
const SCANS: Readonly<Record<string, readonly [() => ReactNode, typeof body]>> = {
  القوام: [BodyScan, body],
  الأداء: [FormScan, reps],
  النبض: [RppgScanCockpit, pulse],
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockReturnValue(undefined);
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
  vi.spyOn(HTMLVideoElement.prototype, "videoWidth", "get").mockReturnValue(640);
  vi.spyOn(HTMLVideoElement.prototype, "videoHeight", "get").mockReturnValue(480);
  const frame = { drawImage: vi.fn(), getImageData: () => ({ data: [120, 90, 80, 255] }) };
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(frame as never);
  for (const save of [body, reps, pulse]) save.mockReset();
});
afterEach(() => {
  cleanUp();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe.each(Object.entries(SCANS))("حفظ تقرير %s", (_, [Scan, save]) => {
  it.each([
    ["رفض", () => save.mockResolvedValueOnce({ saved: false })],
    ["انقطاع", () => save.mockRejectedValueOnce(new TypeError("Failed to fetch"))],
  ])("%s: تنبيه، والإعادة ترسل التقرير نفسه مرة واحدة", async (_name, fail) => {
    fail();
    const box = await show(createElement(Scan));
    await press(button(box, "ابدأ"));
    // فحص النبض وحده يحتاج زمنًا: 240 عيّنة
    await act(() => vi.advanceTimersByTimeAsync(PULSE_MS));
    expect(alertText(box)).toBe(saveText.scanFailed);
    save.mockResolvedValueOnce({ saved: true });
    await press(button(box, saveText.retry));
    expect(save).toHaveBeenCalledTimes(2);
    expect(save.mock.calls[1]).toEqual(save.mock.calls[0]);
    expect(alertText(box)).toBeNull();
    expect(uncaught).toEqual([]);
  });
});
