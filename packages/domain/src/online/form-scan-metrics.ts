import { horizontalTiltDeg, jointAngleDeg, verticalTiltDeg } from "./form-scan-math";
import {
  POSE_LANDMARK,
  type FormExerciseSpec,
  type FormScanExerciseId,
  type PosePoint,
} from "./form-scan-specs";

const TEN = 10;
const ZERO_POINT: PosePoint = { x: 0, y: 0, visibility: 0 };
const HALF = 2;
const MIN_LANDMARKS = 29;
const MIN_VISIBILITY = 0.58;
const FRAME_MIN = 0.01;
const FRAME_MAX = 0.99;
const FULL_STRAIGHT_DEG = 180;
const MIN_BODY_NORM = 0.25;
const DEFAULT_TRACKED_Y = 0.5;
const DEFAULT_BODY_NORM = 0.65;

function round1(value: number): number {
  return Math.round(value * TEN) / TEN;
}

function pt(landmarks: readonly PosePoint[], idx: number): PosePoint {
  return landmarks[idx] ?? ZERO_POINT;
}

function pointVis(p: PosePoint): number {
  return p.visibility ?? 1;
}

function isInFrame(p: PosePoint): boolean {
  return (
    pointVis(p) >= MIN_VISIBILITY &&
    p.x >= FRAME_MIN &&
    p.x <= FRAME_MAX &&
    p.y >= FRAME_MIN &&
    p.y <= FRAME_MAX
  );
}

function requiredJointsVisible(
  exerciseId: FormScanExerciseId,
  joints: {
    shoulder: PosePoint;
    elbow: PosePoint;
    wrist: PosePoint;
    hip: PosePoint;
    knee: PosePoint;
    ankle: PosePoint;
  },
): boolean {
  if (exerciseId === "pushup" || exerciseId === "overhead_press") {
    return (
      isInFrame(joints.shoulder) &&
      isInFrame(joints.elbow) &&
      isInFrame(joints.wrist) &&
      isInFrame(joints.hip)
    );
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

export interface ExtractedFrameMetrics {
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
  joints: {
    shoulder: PosePoint;
    elbow: PosePoint;
    wrist: PosePoint;
    hip: PosePoint;
    knee: PosePoint;
    ankle: PosePoint;
  },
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
    return {
      primaryAngleDeg: jointAngleDeg(joints.shoulder, joints.hip, joints.knee),
      torsoLeanDeg: baseTorso,
      trackedY: joints.wrist.y,
    };
  }
  if (exerciseId === "overhead_press") {
    return {
      primaryAngleDeg: jointAngleDeg(joints.shoulder, joints.elbow, joints.wrist),
      torsoLeanDeg: baseTorso,
      trackedY: joints.wrist.y,
    };
  }
  const leftKnee = jointAngleDeg(
    pt(landmarks, POSE_LANDMARK.LEFT_HIP),
    pt(landmarks, POSE_LANDMARK.LEFT_KNEE),
    pt(landmarks, POSE_LANDMARK.LEFT_ANKLE),
  );
  const rightKnee = jointAngleDeg(
    pt(landmarks, POSE_LANDMARK.RIGHT_HIP),
    pt(landmarks, POSE_LANDMARK.RIGHT_KNEE),
    pt(landmarks, POSE_LANDMARK.RIGHT_ANKLE),
  );
  return {
    primaryAngleDeg:
      exerciseId === "lunge"
        ? Math.min(leftKnee, rightKnee)
        : jointAngleDeg(joints.hip, joints.knee, joints.ankle),
    torsoLeanDeg: baseTorso,
    trackedY: joints.hip.y,
  };
}

function pickSideJoints(landmarks: readonly PosePoint[], left: boolean) {
  return {
    shoulder: pt(landmarks, left ? POSE_LANDMARK.LEFT_SHOULDER : POSE_LANDMARK.RIGHT_SHOULDER),
    elbow: pt(landmarks, left ? POSE_LANDMARK.LEFT_ELBOW : POSE_LANDMARK.RIGHT_ELBOW),
    wrist: pt(landmarks, left ? POSE_LANDMARK.LEFT_WRIST : POSE_LANDMARK.RIGHT_WRIST),
    hip: pt(landmarks, left ? POSE_LANDMARK.LEFT_HIP : POSE_LANDMARK.RIGHT_HIP),
    knee: pt(landmarks, left ? POSE_LANDMARK.LEFT_KNEE : POSE_LANDMARK.RIGHT_KNEE),
    ankle: pt(landmarks, left ? POSE_LANDMARK.LEFT_ANKLE : POSE_LANDMARK.RIGHT_ANKLE),
  };
}

export function extractMetrics(
  exercise: FormExerciseSpec,
  landmarks: readonly PosePoint[],
  worldLandmarks?: readonly PosePoint[] | null,
): ExtractedFrameMetrics {
  if (landmarks.length < MIN_LANDMARKS) {
    return {
      primaryAngleDeg: FULL_STRAIGHT_DEG,
      torsoLeanDeg: 0,
      symmetryTiltDeg: 0,
      trackedY: DEFAULT_TRACKED_Y,
      bodyHeightNorm: DEFAULT_BODY_NORM,
      valid: false,
    };
  }
  const left = pickSide(landmarks) === "left";
  const screenJoints = pickSideJoints(landmarks, left);
  const valid = requiredJointsVisible(exercise.id, screenJoints);
  const angleSource =
    worldLandmarks && worldLandmarks.length >= MIN_LANDMARKS ? worldLandmarks : landmarks;
  const shoulderTilt = horizontalTiltDeg(
    pt(landmarks, POSE_LANDMARK.LEFT_SHOULDER),
    pt(landmarks, POSE_LANDMARK.RIGHT_SHOULDER),
  );
  const hipTilt = horizontalTiltDeg(
    pt(landmarks, POSE_LANDMARK.LEFT_HIP),
    pt(landmarks, POSE_LANDMARK.RIGHT_HIP),
  );
  const { primaryAngleDeg, torsoLeanDeg } = computePrimaryAngle(
    exercise.id,
    angleSource,
    pickSideJoints(angleSource, left),
  );
  const { trackedY } = computePrimaryAngle(exercise.id, landmarks, screenJoints);
  const bodyHeightNorm = Math.max(
    MIN_BODY_NORM,
    Math.abs(screenJoints.ankle.y - pt(landmarks, POSE_LANDMARK.NOSE).y),
  );
  return {
    primaryAngleDeg,
    torsoLeanDeg,
    symmetryTiltDeg: round1((shoulderTilt + hipTilt) / HALF),
    trackedY,
    bodyHeightNorm,
    valid,
  };
}
