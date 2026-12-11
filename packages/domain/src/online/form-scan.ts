import { buildCoachStatusLabels, buildLiveCue, missingBodyCue } from "./form-scan-cues";
import { gradeRep } from "./form-scan-grading";
import {
  POSE_LANDMARK,
  getFormExerciseSpec,
  type ActiveRepBuffer,
  type FormExerciseSpec,
  type FormScanExerciseId,
  type FormScanSessionOptions,
  type FormScanSessionState,
  type LiveFormTelemetry,
  type PosePoint,
} from "./form-scan-specs";

export { finalizeFormScan } from "./form-scan-grading";
export * from "./form-scan-specs";

const ZERO_POINT: PosePoint = { x: 0, y: 0, visibility: 0 };
const DEFAULT_HEIGHT_CM = 172;
const CM_PER_METER = 100;
const MS_PER_SEC = 1000;
const TEN = 10;
const HUNDRED = 100;
const HALF = 2;
const MIN_LANDMARKS = 29;
const MIN_VISIBILITY = 0.45;
const FRAME_MIN = 0.01;
const FRAME_MAX = 0.99;
const FULL_STRAIGHT_DEG = 180;
const RAD_TO_DEG = FULL_STRAIGHT_DEG / Math.PI;
const EPSILON = 1e-5;
const SMALL_DX = 1e-4;
const MIN_BODY_NORM = 0.25;
const DEFAULT_TRACKED_Y = 0.5;
const DEFAULT_BODY_NORM = 0.65;
const PREGNANT_IDEAL_DEPTH = 108;
const PREGNANT_WARN_DEPTH = 120;
const PREGNANT_BOTTOM_THRESHOLD = 126;
const MIN_REP_DURATION_MS = 450;
const MIN_DT_SEC = 0.005;
const MIN_SPEED_SAMPLE = 0.04;
const MAX_REALISTIC_SPEED_MS = 2.8;
const MAX_WAVE_POINTS = 180;
const INVERTED_START_OFFSET = 8;
const STANDARD_START_OFFSET = 6;
const RETURN_OFFSET = 4;
const MOVE_BACK_OFFSET = 6;

function round1(value: number): number { return Math.round(value * TEN) / TEN; }
function round2(value: number): number { return Math.round(value * HUNDRED) / HUNDRED; }
function round3(value: number): number { return Math.round(value * MS_PER_SEC) / MS_PER_SEC; }
function pt(landmarks: readonly PosePoint[], idx: number): PosePoint { return landmarks[idx] ?? ZERO_POINT; }

export function jointAngleDeg(a: PosePoint, b: PosePoint, c: PosePoint): number {
  const bax = a.x - b.x;
  const bay = a.y - b.y;
  const bcx = c.x - b.x;
  const bcy = c.y - b.y;
  const magA = Math.hypot(bax, bay);
  const magC = Math.hypot(bcx, bcy);
  if (magA < EPSILON || magC < EPSILON) return FULL_STRAIGHT_DEG;
  const cos = Math.max(-1, Math.min(1, (bax * bcx + bay * bcy) / (magA * magC)));
  return round1(Math.acos(cos) * RAD_TO_DEG);
}

export function verticalTiltDeg(top: PosePoint, bottom: PosePoint): number {
  const dx = Math.abs(top.x - bottom.x);
  const dy = Math.abs(bottom.y - top.y);
  if (dx < EPSILON && dy < EPSILON) return 0;
  return round1(Math.atan2(dx, Math.max(dy, EPSILON)) * RAD_TO_DEG);
}

export function horizontalTiltDeg(left: PosePoint, right: PosePoint): number {
  const dx = Math.abs(right.x - left.x);
  const dy = Math.abs(right.y - left.y);
  if (dx < SMALL_DX) return 0;
  return round1(Math.atan2(dy, dx) * RAD_TO_DEG);
}

function pointVis(p: PosePoint): number {
  return p.visibility ?? 1;
}

function isInFrame(p: PosePoint): boolean {
  return pointVis(p) >= MIN_VISIBILITY && p.x >= FRAME_MIN && p.x <= FRAME_MAX && p.y >= FRAME_MIN && p.y <= FRAME_MAX;
}

function requiredJointsVisible(
  exerciseId: FormScanExerciseId,
  joints: { shoulder: PosePoint; elbow: PosePoint; wrist: PosePoint; hip: PosePoint; knee: PosePoint; ankle: PosePoint },
): boolean {
  if (exerciseId === "pushup" || exerciseId === "overhead_press") {
    return isInFrame(joints.shoulder) && isInFrame(joints.elbow) && isInFrame(joints.wrist) && isInFrame(joints.hip);
  }
  return isInFrame(joints.hip) && isInFrame(joints.knee) && isInFrame(joints.ankle);
}

function pickSide(landmarks: readonly PosePoint[]): "left" | "right" {
  const leftScore =
    pointVis(pt(landmarks, POSE_LANDMARK.LEFT_SHOULDER)) +
    pointVis(pt(landmarks, POSE_LANDMARK.LEFT_HIP)) +
    pointVis(pt(landmarks, POSE_LANDMARK.LEFT_KNEE));
  const rightScore =
    pointVis(pt(landmarks, POSE_LANDMARK.RIGHT_SHOULDER)) +
    pointVis(pt(landmarks, POSE_LANDMARK.RIGHT_HIP)) +
    pointVis(pt(landmarks, POSE_LANDMARK.RIGHT_KNEE));
  return leftScore >= rightScore ? "left" : "right";
}

interface ExtractedFrameMetrics {
  readonly primaryAngleDeg: number;
  readonly torsoLeanDeg: number;
  readonly symmetryTiltDeg: number;
  readonly trackedY: number;
  readonly bodyHeightNorm: number;
  readonly valid: boolean;
}

function computePrimaryAngle(
  exerciseId: FormScanExerciseId,
  landmarks: readonly PosePoint[],
  joints: { shoulder: PosePoint; elbow: PosePoint; wrist: PosePoint; hip: PosePoint; knee: PosePoint; ankle: PosePoint },
): { primaryAngleDeg: number; torsoLeanDeg: number; trackedY: number } {
  const baseTorso = verticalTiltDeg(joints.shoulder, joints.hip);
  if (exerciseId === "pushup") {
    const bodyLineDeg = jointAngleDeg(joints.shoulder, joints.hip, joints.ankle);
    return {
      primaryAngleDeg: jointAngleDeg(joints.shoulder, joints.elbow, joints.wrist),
      torsoLeanDeg: round1(Math.abs(FULL_STRAIGHT_DEG - bodyLineDeg)),
      trackedY: joints.shoulder.y,
    };
  }
  if (exerciseId === "deadlift") {
    return { primaryAngleDeg: jointAngleDeg(joints.shoulder, joints.hip, joints.knee), torsoLeanDeg: baseTorso, trackedY: joints.wrist.y };
  }
  if (exerciseId === "overhead_press") {
    return { primaryAngleDeg: jointAngleDeg(joints.shoulder, joints.elbow, joints.wrist), torsoLeanDeg: baseTorso, trackedY: joints.wrist.y };
  }
  const leftKnee = jointAngleDeg(pt(landmarks, POSE_LANDMARK.LEFT_HIP), pt(landmarks, POSE_LANDMARK.LEFT_KNEE), pt(landmarks, POSE_LANDMARK.LEFT_ANKLE));
  const rightKnee = jointAngleDeg(pt(landmarks, POSE_LANDMARK.RIGHT_HIP), pt(landmarks, POSE_LANDMARK.RIGHT_KNEE), pt(landmarks, POSE_LANDMARK.RIGHT_ANKLE));
  return {
    primaryAngleDeg: exerciseId === "lunge" ? Math.min(leftKnee, rightKnee) : jointAngleDeg(joints.hip, joints.knee, joints.ankle),
    torsoLeanDeg: baseTorso,
    trackedY: joints.hip.y,
  };
}

function extractMetrics(exercise: FormExerciseSpec, landmarks: readonly PosePoint[]): ExtractedFrameMetrics {
  if (landmarks.length < MIN_LANDMARKS) {
    return { primaryAngleDeg: FULL_STRAIGHT_DEG, torsoLeanDeg: 0, symmetryTiltDeg: 0, trackedY: DEFAULT_TRACKED_Y, bodyHeightNorm: DEFAULT_BODY_NORM, valid: false };
  }
  const left = pickSide(landmarks) === "left";
  const joints = {
    shoulder: pt(landmarks, left ? POSE_LANDMARK.LEFT_SHOULDER : POSE_LANDMARK.RIGHT_SHOULDER),
    elbow: pt(landmarks, left ? POSE_LANDMARK.LEFT_ELBOW : POSE_LANDMARK.RIGHT_ELBOW),
    wrist: pt(landmarks, left ? POSE_LANDMARK.LEFT_WRIST : POSE_LANDMARK.RIGHT_WRIST),
    hip: pt(landmarks, left ? POSE_LANDMARK.LEFT_HIP : POSE_LANDMARK.RIGHT_HIP),
    knee: pt(landmarks, left ? POSE_LANDMARK.LEFT_KNEE : POSE_LANDMARK.RIGHT_KNEE),
    ankle: pt(landmarks, left ? POSE_LANDMARK.LEFT_ANKLE : POSE_LANDMARK.RIGHT_ANKLE),
  };
  const valid = requiredJointsVisible(exercise.id, joints);
  const shoulderTilt = horizontalTiltDeg(pt(landmarks, POSE_LANDMARK.LEFT_SHOULDER), pt(landmarks, POSE_LANDMARK.RIGHT_SHOULDER));
  const hipTilt = horizontalTiltDeg(pt(landmarks, POSE_LANDMARK.LEFT_HIP), pt(landmarks, POSE_LANDMARK.RIGHT_HIP));
  const { primaryAngleDeg, torsoLeanDeg, trackedY } = computePrimaryAngle(exercise.id, landmarks, joints);
  const bodyHeightNorm = Math.max(MIN_BODY_NORM, Math.abs(joints.ankle.y - pt(landmarks, POSE_LANDMARK.NOSE).y));
  return { primaryAngleDeg, torsoLeanDeg, symmetryTiltDeg: round1((shoulderTilt + hipTilt) / HALF), trackedY, bodyHeightNorm, valid };
}

export function createFormScanSession(options: FormScanSessionOptions): FormScanSessionState {
  const baseExercise = getFormExerciseSpec(options.exerciseId);
  const femaleStage = options.femaleStage ?? "standard";
  const applyPregnancyGuard = femaleStage === "pregnant" && (baseExercise.id === "squat" || baseExercise.id === "lunge");
  const exercise: FormExerciseSpec = applyPregnancyGuard
    ? { ...baseExercise, idealDepthDeg: PREGNANT_IDEAL_DEPTH, warnDepthDeg: PREGNANT_WARN_DEPTH, bottomThresholdDeg: PREGNANT_BOTTOM_THRESHOLD }
    : baseExercise;

  return {
    exercise,
    heightMeters: (options.heightCm ?? DEFAULT_HEIGHT_CM) / CM_PER_METER,
    femaleStage,
    phase: "ready",
    framesAnalyzed: 0,
    firstTimestampMs: null,
    lastTimestampMs: null,
    prevTrackedY: null,
    prevTimestampMs: null,
    activeRep: null,
    reps: [],
    wave: [],
  };
}

function computeInstantSpeed(session: FormScanSessionState, timestampMs: number, trackedY: number, bodyHeightNorm: number): number {
  let speed = 0;
  if (session.prevTrackedY !== null && session.prevTimestampMs !== null) {
    const dtSec = (timestampMs - session.prevTimestampMs) / MS_PER_SEC;
    if (dtSec > MIN_DT_SEC) {
      const dyMeters = (Math.abs(trackedY - session.prevTrackedY) / bodyHeightNorm) * session.heightMeters;
      speed = Math.min(MAX_REALISTIC_SPEED_MS, round2(dyMeters / dtSec));
    }
  }
  session.prevTrackedY = trackedY;
  session.prevTimestampMs = timestampMs;
  return speed;
}

function maybeStartRep(session: FormScanSessionState, timestampMs: number, m: ExtractedFrameMetrics, instantSpeedMs: number): void {
  const ex = session.exercise;
  const movingIntoRep = ex.invertedDirection === true
    ? m.primaryAngleDeg > ex.startThresholdDeg + INVERTED_START_OFFSET
    : m.primaryAngleDeg < ex.startThresholdDeg - STANDARD_START_OFFSET;
  if (!movingIntoRep) {
    session.phase = "ready";
    return;
  }
  session.phase = "descending";
  session.activeRep = {
    startedAtMs: timestampMs,
    bottomAtMs: null,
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

function updatePhaseTransitions(
  session: FormScanSessionState,
  buf: ActiveRepBuffer,
  angle: number,
  instantSpeedMs: number,
): void {
  const ex = session.exercise;
  const inverted = ex.invertedDirection === true;
  const reachedExtreme = inverted ? angle >= ex.bottomThresholdDeg : angle <= ex.bottomThresholdDeg;
  if (reachedExtreme && session.phase === "descending") session.phase = "bottom";

  if (session.phase !== "bottom" && session.phase !== "ascending") return;
  const movingBack = inverted
    ? angle < buf.extremeAngleDeg - MOVE_BACK_OFFSET
    : angle > buf.extremeAngleDeg + MOVE_BACK_OFFSET;
  if (!movingBack) return;
  session.phase = "ascending";
  buf.peakSpeedMs = Math.max(buf.peakSpeedMs, instantSpeedMs);
  if (instantSpeedMs > MIN_SPEED_SAMPLE) buf.speedSamples.push(instantSpeedMs);
}

function advanceActiveRep(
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

  if (isMoreExtremeAngle(inverted, m.primaryAngleDeg, buf.extremeAngleDeg)) {
    buf.extremeAngleDeg = m.primaryAngleDeg;
    buf.bottomAtMs = timestampMs;
  }
  updatePhaseTransitions(session, buf, m.primaryAngleDeg, instantSpeedMs);

  const inReturnPhase = session.phase === "bottom" || session.phase === "ascending";
  const longEnough = timestampMs - buf.startedAtMs >= MIN_REP_DURATION_MS;
  if (inReturnPhase && longEnough && hasReturnedToStart(inverted, m.primaryAngleDeg, ex.startThresholdDeg)) {
    buf.lockoutAngleDeg = m.primaryAngleDeg;
    session.reps.push(gradeRep(ex, session.reps.length + 1, buf, timestampMs, session.reps[0]?.peakSpeedMs ?? null));
    session.activeRep = null;
    session.phase = "lockout";
  }
}

export function processFormFrame(session: FormScanSessionState, timestampMs: number, landmarks: readonly PosePoint[]): LiveFormTelemetry {
  session.framesAnalyzed += 1;
  session.firstTimestampMs ??= timestampMs;
  session.lastTimestampMs = timestampMs;

  const m = extractMetrics(session.exercise, landmarks);
  if (!m.valid) {
    const missing = missingBodyCue(session.exercise.id);
    return {
      phase: "ready", primaryAngleDeg: null, torsoLeanDeg: null, symmetryTiltDeg: null,
      instantSpeedMs: 0, repsCompleted: session.reps.length,
      cueAr: missing.cueAr, voiceCueAr: missing.voiceCueAr,
      depthStatusAr: "خارج الكادر", postureStatusAr: "خارج الكادر", bodyDetected: false,
    };
  }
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
  const labels = buildCoachStatusLabels(session.exercise, m.primaryAngleDeg, m.torsoLeanDeg, m.symmetryTiltDeg, session.phase);
  const voiceCueAr = session.reps.length > prevReps ? `كفو! تكرار ${String(session.reps.length)}` : cueAr;
  return {
    phase: session.phase, primaryAngleDeg: Math.round(m.primaryAngleDeg),
    torsoLeanDeg: Math.round(m.torsoLeanDeg), symmetryTiltDeg: Math.round(m.symmetryTiltDeg),
    instantSpeedMs, repsCompleted: session.reps.length, cueAr, voiceCueAr,
    depthStatusAr: labels.depthStatusAr, postureStatusAr: labels.postureStatusAr, bodyDetected: true,
  };
}
