import { gradeRep } from "./form-scan-grading";
import type { ExtractedFrameMetrics } from "./form-scan-metrics";
import type { ActiveRepBuffer, FormScanSessionState } from "./form-scan-specs";

const TEN = 10;
const HUNDRED = 100;
const MS_PER_SEC = 1000;
const MIN_REP_DURATION_MS = 1050;
const REP_COOLDOWN_MS = 400;
const CONFIRM_FRAMES_REQUIRED = 2;
const MIN_DISPLACEMENT_RATIO = 0.09;
const EMA_ALPHA = 0.38;
const MIN_DT_SEC = 0.005;
const MIN_SPEED_SAMPLE = 0.04;
const MAX_REALISTIC_SPEED_MS = 2.8;
const INVERTED_START_OFFSET = 8;
const STANDARD_START_OFFSET = 6;
const RETURN_OFFSET = 4;
const MOVE_BACK_OFFSET = 6;

function round1(value: number): number {
  return Math.round(value * TEN) / TEN;
}
function round2(value: number): number {
  return Math.round(value * HUNDRED) / HUNDRED;
}

function ema(prev: number | null, next: number): number {
  return prev === null ? next : prev + EMA_ALPHA * (next - prev);
}

export function smoothMetrics(
  session: FormScanSessionState,
  raw: ExtractedFrameMetrics,
): ExtractedFrameMetrics {
  session.smoothAngleDeg = ema(session.smoothAngleDeg, raw.primaryAngleDeg);
  session.smoothTorsoDeg = ema(session.smoothTorsoDeg, raw.torsoLeanDeg);
  session.smoothSymDeg = ema(session.smoothSymDeg, raw.symmetryTiltDeg);
  session.smoothTrackedY = ema(session.smoothTrackedY, raw.trackedY);
  return {
    ...raw,
    primaryAngleDeg: round1(session.smoothAngleDeg),
    torsoLeanDeg: round1(session.smoothTorsoDeg),
    symmetryTiltDeg: round1(session.smoothSymDeg),
    trackedY: session.smoothTrackedY,
  };
}

export function computeInstantSpeed(
  session: FormScanSessionState,
  timestampMs: number,
  trackedY: number,
  bodyHeightNorm: number,
): number {
  let speed = 0;
  if (session.prevTrackedY !== null && session.prevTimestampMs !== null) {
    const dtSec = (timestampMs - session.prevTimestampMs) / MS_PER_SEC;
    if (dtSec > MIN_DT_SEC) {
      const dyMeters =
        (Math.abs(trackedY - session.prevTrackedY) / bodyHeightNorm) * session.heightMeters;
      speed = Math.min(MAX_REALISTIC_SPEED_MS, round2(dyMeters / dtSec));
    }
  }
  session.prevTrackedY = trackedY;
  session.prevTimestampMs = timestampMs;
  return speed;
}

export function maybeStartRep(
  session: FormScanSessionState,
  timestampMs: number,
  m: ExtractedFrameMetrics,
  instantSpeedMs: number,
): void {
  if (
    session.lastRepCompletedAtMs !== null &&
    timestampMs - session.lastRepCompletedAtMs < REP_COOLDOWN_MS
  ) {
    return;
  }
  const ex = session.exercise;
  const movingIntoRep =
    ex.invertedDirection === true
      ? m.primaryAngleDeg > ex.startThresholdDeg + INVERTED_START_OFFSET
      : m.primaryAngleDeg < ex.startThresholdDeg - STANDARD_START_OFFSET;
  if (!movingIntoRep) {
    session.phase = "ready";
    return;
  }
  session.phase = "descending";
  session.activeRep = {
    startedAtMs: timestampMs,
    startTrackedY: m.trackedY,
    maxDisplacementNorm: 0,
    bottomAtMs: null,
    bottomConfirmFrames: 0,
    returnConfirmFrames: 0,
    extremeAngleDeg: m.primaryAngleDeg,
    lockoutAngleDeg: m.primaryAngleDeg,
    maxTorsoLeanDeg: m.torsoLeanDeg,
    maxSymmetryTiltDeg: m.symmetryTiltDeg,
    peakSpeedMs: instantSpeedMs,
    speedSamples: instantSpeedMs > MIN_SPEED_SAMPLE ? [instantSpeedMs] : [],
  };
}

function isMoreExtremeAngle(inverted: boolean, angle: number, current: number): boolean {
  return inverted ? angle > current : angle < current;
}
function hasReturnedToStart(inverted: boolean, angle: number, startThreshold: number): boolean {
  return inverted ? angle <= startThreshold + RETURN_OFFSET : angle >= startThreshold;
}
function isMovingBack(inverted: boolean, angle: number, extreme: number): boolean {
  return inverted ? angle < extreme - MOVE_BACK_OFFSET : angle > extreme + MOVE_BACK_OFFSET;
}

function updatePhaseTransitions(
  session: FormScanSessionState,
  buf: ActiveRepBuffer,
  m: ExtractedFrameMetrics,
  instantSpeedMs: number,
): void {
  const ex = session.exercise;
  const inverted = ex.invertedDirection === true;
  const reachedExtreme = inverted
    ? m.primaryAngleDeg >= ex.bottomThresholdDeg
    : m.primaryAngleDeg <= ex.bottomThresholdDeg;
  if (reachedExtreme && buf.maxDisplacementNorm >= m.bodyHeightNorm * MIN_DISPLACEMENT_RATIO) {
    buf.bottomConfirmFrames += 1;
  }
  if (buf.bottomConfirmFrames >= CONFIRM_FRAMES_REQUIRED && session.phase === "descending") {
    session.phase = "bottom";
  }
  if (
    (session.phase !== "bottom" && session.phase !== "ascending") ||
    !isMovingBack(inverted, m.primaryAngleDeg, buf.extremeAngleDeg)
  ) {
    return;
  }
  session.phase = "ascending";
  buf.peakSpeedMs = Math.max(buf.peakSpeedMs, instantSpeedMs);
  if (instantSpeedMs > MIN_SPEED_SAMPLE) buf.speedSamples.push(instantSpeedMs);
}

export function advanceActiveRep(
  session: FormScanSessionState,
  buf: ActiveRepBuffer,
  timestampMs: number,
  m: ExtractedFrameMetrics,
  instantSpeedMs: number,
): void {
  const ex = session.exercise;
  const inverted = ex.invertedDirection === true;
  buf.maxTorsoLeanDeg = Math.max(buf.maxTorsoLeanDeg, m.torsoLeanDeg);
  buf.maxSymmetryTiltDeg = Math.max(buf.maxSymmetryTiltDeg, m.symmetryTiltDeg);
  buf.maxDisplacementNorm = Math.max(
    buf.maxDisplacementNorm,
    Math.abs(m.trackedY - buf.startTrackedY),
  );

  if (isMoreExtremeAngle(inverted, m.primaryAngleDeg, buf.extremeAngleDeg)) {
    buf.extremeAngleDeg = m.primaryAngleDeg;
    buf.bottomAtMs = timestampMs;
  }
  updatePhaseTransitions(session, buf, m, instantSpeedMs);

  const inReturnPhase = session.phase === "bottom" || session.phase === "ascending";
  if (inReturnPhase && hasReturnedToStart(inverted, m.primaryAngleDeg, ex.startThresholdDeg)) {
    buf.returnConfirmFrames += 1;
  }
  const longEnough = timestampMs - buf.startedAtMs >= MIN_REP_DURATION_MS;
  if (inReturnPhase && longEnough && buf.returnConfirmFrames >= CONFIRM_FRAMES_REQUIRED) {
    buf.lockoutAngleDeg = m.primaryAngleDeg;
    session.reps.push(
      gradeRep(ex, session.reps.length + 1, buf, timestampMs, session.reps[0]?.peakSpeedMs ?? null),
    );
    session.lastRepCompletedAtMs = timestampMs;
    session.activeRep = null;
    session.phase = "lockout";
  }
}
