import { buildCoachStatusLabels, buildLiveCue, missingBodyCue } from "./form-scan-cues";
import { extractMetrics } from "./form-scan-metrics";
import {
  advanceActiveRep,
  computeInstantSpeed,
  maybeStartRep,
  smoothMetrics,
} from "./form-scan-reps";
import {
  getFormExerciseSpec,
  type FormExerciseSpec,
  type FormScanSessionOptions,
  type FormScanSessionState,
  type LiveFormTelemetry,
  type PosePoint,
} from "./form-scan-specs";

export { finalizeFormScan } from "./form-scan-grading";
export { horizontalTiltDeg, jointAngleDeg, verticalTiltDeg } from "./form-scan-math";
export * from "./form-scan-specs";

const DEFAULT_HEIGHT_CM = 172;
const CM_PER_METER = 100;
const MS_PER_SEC = 1000;
const TEN = 10;
const HALF = 2;
const PREGNANT_IDEAL_DEPTH = 108;
const PREGNANT_WARN_DEPTH = 120;
const PREGNANT_BOTTOM_THRESHOLD = 126;
const MAX_WAVE_POINTS = 180;

function round1(value: number): number {
  return Math.round(value * TEN) / TEN;
}
function round3(value: number): number {
  return Math.round(value * MS_PER_SEC) / MS_PER_SEC;
}

export function createFormScanSession(options: FormScanSessionOptions): FormScanSessionState {
  const baseExercise = getFormExerciseSpec(options.exerciseId);
  const femaleStage = options.femaleStage ?? "standard";
  const applyPregnancyGuard =
    femaleStage === "pregnant" && (baseExercise.id === "squat" || baseExercise.id === "lunge");
  const exercise: FormExerciseSpec = applyPregnancyGuard
    ? {
        ...baseExercise,
        idealDepthDeg: PREGNANT_IDEAL_DEPTH,
        warnDepthDeg: PREGNANT_WARN_DEPTH,
        bottomThresholdDeg: PREGNANT_BOTTOM_THRESHOLD,
      }
    : baseExercise;

  return {
    exercise,
    heightMeters: (options.heightCm ?? DEFAULT_HEIGHT_CM) / CM_PER_METER,
    femaleStage,
    phase: "ready",
    framesAnalyzed: 0,
    firstTimestampMs: null,
    lastTimestampMs: null,
    lastRepCompletedAtMs: null,
    smoothAngleDeg: null,
    smoothTorsoDeg: null,
    smoothSymDeg: null,
    smoothTrackedY: null,
    prevTrackedY: null,
    prevTimestampMs: null,
    activeRep: null,
    reps: [],
    wave: [],
  };
}

function missingBodyTelemetry(session: FormScanSessionState): LiveFormTelemetry {
  const missing = missingBodyCue(session.exercise.id);
  return {
    phase: "ready",
    primaryAngleDeg: null,
    torsoLeanDeg: null,
    symmetryTiltDeg: null,
    instantSpeedMs: 0,
    repsCompleted: session.reps.length,
    cueAr: missing.cueAr,
    voiceCueAr: missing.voiceCueAr,
    depthStatusAr: "خارج الكادر",
    postureStatusAr: "خارج الكادر",
    bodyDetected: false,
  };
}

export function processFormFrame(
  session: FormScanSessionState,
  timestampMs: number,
  landmarks: readonly PosePoint[],
  worldLandmarks?: readonly PosePoint[] | null,
): LiveFormTelemetry {
  session.framesAnalyzed += 1;
  session.firstTimestampMs ??= timestampMs;
  session.lastTimestampMs = timestampMs;

  const raw = extractMetrics(session.exercise, landmarks, worldLandmarks);
  if (!raw.valid) return missingBodyTelemetry(session);
  const m = smoothMetrics(session, raw);
  const instantSpeedMs = computeInstantSpeed(session, timestampMs, m.trackedY, m.bodyHeightNorm);
  const prevReps = session.reps.length;
  if (session.activeRep === null) maybeStartRep(session, timestampMs, m, instantSpeedMs);
  else advanceActiveRep(session, session.activeRep, timestampMs, m, instantSpeedMs);

  const tSec = round1((timestampMs - session.firstTimestampMs) / MS_PER_SEC);
  const heightNorm = Math.max(0, Math.min(1, round3(1 - m.trackedY)));
  if (session.wave.length < MAX_WAVE_POINTS) {
    session.wave.push({ tSec, heightNorm, speedMs: instantSpeedMs, phase: session.phase });
  } else if (session.framesAnalyzed % HALF === 0) {
    session.wave.shift();
    session.wave.push({ tSec, heightNorm, speedMs: instantSpeedMs, phase: session.phase });
  }
  const cueAr = buildLiveCue(session.exercise, session.phase, m.torsoLeanDeg, m.symmetryTiltDeg);
  const labels = buildCoachStatusLabels(
    session.exercise,
    m.primaryAngleDeg,
    m.torsoLeanDeg,
    m.symmetryTiltDeg,
    session.phase,
  );
  const voiceCueAr =
    session.reps.length > prevReps ? `كفو! تكرار ${String(session.reps.length)}` : cueAr;
  return {
    phase: session.phase,
    primaryAngleDeg: Math.round(m.primaryAngleDeg),
    torsoLeanDeg: Math.round(m.torsoLeanDeg),
    symmetryTiltDeg: Math.round(m.symmetryTiltDeg),
    instantSpeedMs,
    repsCompleted: session.reps.length,
    cueAr,
    voiceCueAr,
    depthStatusAr: labels.depthStatusAr,
    postureStatusAr: labels.postureStatusAr,
    bodyDetected: true,
  };
}
