import type { FemaleStage } from "./profile";

export interface PosePoint {
  readonly x: number;
  readonly y: number;
  readonly z?: number;
  readonly visibility?: number;
}

export const FORM_SCAN_EXERCISE_IDS = [
  "squat",
  "pushup",
  "deadlift",
  "overhead_press",
  "lunge",
] as const;

export type FormScanExerciseId = (typeof FORM_SCAN_EXERCISE_IDS)[number];
export type FormScanPhase = "ready" | "descending" | "bottom" | "ascending" | "lockout";
export type FormCheckStatus = "pass" | "warn" | "fault";

export interface FormExerciseSpec {
  readonly id: FormScanExerciseId;
  readonly nameAr: string;
  readonly subtitleAr: string;
  readonly cameraAngleAr: string;
  readonly primaryMetricAr: string;
  readonly pregnantSafe: boolean;
  readonly startThresholdDeg: number;
  readonly bottomThresholdDeg: number;
  readonly idealDepthDeg: number;
  readonly warnDepthDeg: number;
  readonly idealLockoutDeg: number;
  readonly maxTorsoLeanDeg: number;
  readonly maxSymmetryTiltDeg: number;
  readonly minControlledDescentSec: number;
  readonly invertedDirection?: boolean;
}

export const POSE_LANDMARK = {
  NOSE: 0,
  LEFT_SHOULDER: 11,
  RIGHT_SHOULDER: 12,
  LEFT_ELBOW: 13,
  RIGHT_ELBOW: 14,
  LEFT_WRIST: 15,
  RIGHT_WRIST: 16,
  LEFT_HIP: 23,
  RIGHT_HIP: 24,
  LEFT_KNEE: 25,
  RIGHT_KNEE: 26,
  LEFT_ANKLE: 27,
  RIGHT_ANKLE: 28,
} as const;

export const POSE_SKELETON_CONNECTIONS: readonly (readonly [number, number])[] = [
  [POSE_LANDMARK.LEFT_SHOULDER, POSE_LANDMARK.RIGHT_SHOULDER],
  [POSE_LANDMARK.LEFT_SHOULDER, POSE_LANDMARK.LEFT_ELBOW],
  [POSE_LANDMARK.LEFT_ELBOW, POSE_LANDMARK.LEFT_WRIST],
  [POSE_LANDMARK.RIGHT_SHOULDER, POSE_LANDMARK.RIGHT_ELBOW],
  [POSE_LANDMARK.RIGHT_ELBOW, POSE_LANDMARK.RIGHT_WRIST],
  [POSE_LANDMARK.LEFT_SHOULDER, POSE_LANDMARK.LEFT_HIP],
  [POSE_LANDMARK.RIGHT_SHOULDER, POSE_LANDMARK.RIGHT_HIP],
  [POSE_LANDMARK.LEFT_HIP, POSE_LANDMARK.RIGHT_HIP],
  [POSE_LANDMARK.LEFT_HIP, POSE_LANDMARK.LEFT_KNEE],
  [POSE_LANDMARK.LEFT_KNEE, POSE_LANDMARK.LEFT_ANKLE],
  [POSE_LANDMARK.RIGHT_HIP, POSE_LANDMARK.RIGHT_KNEE],
  [POSE_LANDMARK.RIGHT_KNEE, POSE_LANDMARK.RIGHT_ANKLE],
];

const SQUAT_SPEC: FormExerciseSpec = {
  id: "squat",
  nameAr: "السكوات",
  subtitleAr: "تحليل عمق الركبة، استقامة الجذع، وتوازن الورك",
  cameraAngleAr: "تصوير جانبي أو مائل 45° — كامل الجسم ظاهر",
  primaryMetricAr: "زاوية الركبة",
  pregnantSafe: true,
  startThresholdDeg: 152,
  bottomThresholdDeg: 118,
  idealDepthDeg: 98,
  warnDepthDeg: 112,
  idealLockoutDeg: 162,
  maxTorsoLeanDeg: 36,
  maxSymmetryTiltDeg: 7,
  minControlledDescentSec: 1.2,
};

const PUSHUP_SPEC: FormExerciseSpec = {
  id: "pushup",
  nameAr: "الضغط",
  subtitleAr: "تحليل عمق المرفق، استقامة الجسم، وتحكم النزول",
  cameraAngleAr: "تصوير جانبي على مستوى الأرض — من الرأس حتى الكاحل",
  primaryMetricAr: "زاوية المرفق",
  pregnantSafe: false,
  startThresholdDeg: 150,
  bottomThresholdDeg: 115,
  idealDepthDeg: 92,
  warnDepthDeg: 108,
  idealLockoutDeg: 158,
  maxTorsoLeanDeg: 22,
  maxSymmetryTiltDeg: 8,
  minControlledDescentSec: 1.1,
};

const DEADLIFT_SPEC: FormExerciseSpec = {
  id: "deadlift",
  nameAr: "الرفعة الميتة",
  subtitleAr: "تحليل مفصل الورك، ثبات الظهر، وسرعة السحب",
  cameraAngleAr: "تصوير جانبي أو أمامي — كامل الجسم مع الكاحل",
  primaryMetricAr: "زاوية الورك",
  pregnantSafe: false,
  startThresholdDeg: 154,
  bottomThresholdDeg: 122,
  idealDepthDeg: 102,
  warnDepthDeg: 116,
  idealLockoutDeg: 164,
  maxTorsoLeanDeg: 48,
  maxSymmetryTiltDeg: 6,
  minControlledDescentSec: 1.1,
};

const PRESS_SPEC: FormExerciseSpec = {
  id: "overhead_press",
  nameAr: "الدفع العلوي",
  subtitleAr: "تحليل قفل المرفق، ميلان الظهر، وسرعة الدفع",
  cameraAngleAr: "تصوير جانبي أو أمامي — من القدمين حتى فوق الرأس",
  primaryMetricAr: "امتداد المرفق",
  pregnantSafe: false,
  startThresholdDeg: 108,
  bottomThresholdDeg: 146,
  idealDepthDeg: 164,
  warnDepthDeg: 152,
  idealLockoutDeg: 164,
  maxTorsoLeanDeg: 14,
  maxSymmetryTiltDeg: 7,
  minControlledDescentSec: 1.2,
  invertedDirection: true,
};

const LUNGE_SPEC: FormExerciseSpec = {
  id: "lunge",
  nameAr: "اللانجز",
  subtitleAr: "تحليل ثبات الركبة الأمامية واستقامة الجذع",
  cameraAngleAr: "تصوير جانبي — كامل الجسم أثناء الخطوة",
  primaryMetricAr: "زاوية الركبة الأمامية",
  pregnantSafe: true,
  startThresholdDeg: 150,
  bottomThresholdDeg: 118,
  idealDepthDeg: 96,
  warnDepthDeg: 112,
  idealLockoutDeg: 160,
  maxTorsoLeanDeg: 22,
  maxSymmetryTiltDeg: 7,
  minControlledDescentSec: 1.1,
};

export const FORM_SCAN_EXERCISES: readonly FormExerciseSpec[] = [
  SQUAT_SPEC,
  PUSHUP_SPEC,
  DEADLIFT_SPEC,
  PRESS_SPEC,
  LUNGE_SPEC,
];

export interface FormCheckItem {
  readonly key: string;
  readonly labelAr: string;
  readonly valueAr: string;
  readonly standardAr: string;
  readonly status: FormCheckStatus;
  readonly tipAr: string;
}

export interface FormRepAnalysis {
  readonly repNumber: number;
  readonly score: number;
  readonly descentSec: number;
  readonly ascentSec: number;
  readonly peakSpeedMs: number;
  readonly avgSpeedMs: number;
  readonly speedDropPctVsRep1: number;
  readonly extremeAngleDeg: number;
  readonly lockoutAngleDeg: number;
  readonly maxTorsoLeanDeg: number;
  readonly maxSymmetryTiltDeg: number;
  readonly checks: readonly FormCheckItem[];
}

export interface FormWavePoint {
  readonly tSec: number;
  readonly heightNorm: number;
  readonly speedMs: number;
  readonly phase: FormScanPhase;
}

export interface LiveFormTelemetry {
  readonly phase: FormScanPhase;
  readonly primaryAngleDeg: number | null;
  readonly torsoLeanDeg: number | null;
  readonly symmetryTiltDeg: number | null;
  readonly instantSpeedMs: number;
  readonly repsCompleted: number;
  readonly cueAr: string;
  readonly voiceCueAr: string;
  readonly depthStatusAr: string;
  readonly postureStatusAr: string;
  readonly bodyDetected: boolean;
}

export interface FormStrengthItem {
  readonly labelAr: string;
  readonly resultAr: string;
  readonly standardAr: string;
}

export interface FormScanReport {
  readonly exerciseId: FormScanExerciseId;
  readonly exerciseNameAr: string;
  readonly framesAnalyzed: number;
  readonly durationSec: number;
  readonly totalReps: number;
  readonly averageScore: number;
  readonly avgAscentSpeedMs: number;
  readonly peakSpeedDropPct: number;
  readonly faultCount: number;
  readonly warnCount: number;
  readonly summaryAr: string;
  readonly reps: readonly FormRepAnalysis[];
  readonly strengths: readonly FormStrengthItem[];
  readonly nextSessionTips: readonly string[];
  readonly wave: readonly FormWavePoint[];
}

export interface FormScanSessionOptions {
  readonly exerciseId: FormScanExerciseId;
  readonly heightCm?: number | undefined;
  readonly femaleStage?: FemaleStage | undefined;
}

export interface ActiveRepBuffer {
  startedAtMs: number;
  startTrackedY: number;
  maxDisplacementNorm: number;
  bottomAtMs: number | null;
  bottomConfirmFrames: number;
  returnConfirmFrames: number;
  extremeAngleDeg: number;
  lockoutAngleDeg: number;
  maxTorsoLeanDeg: number;
  maxSymmetryTiltDeg: number;
  peakSpeedMs: number;
  speedSamples: number[];
}

export interface FormScanSessionState {
  readonly exercise: FormExerciseSpec;
  readonly heightMeters: number;
  readonly femaleStage: FemaleStage;
  phase: FormScanPhase;
  framesAnalyzed: number;
  firstTimestampMs: number | null;
  lastTimestampMs: number | null;
  lastRepCompletedAtMs: number | null;
  smoothAngleDeg: number | null;
  smoothTorsoDeg: number | null;
  smoothSymDeg: number | null;
  smoothTrackedY: number | null;
  prevTrackedY: number | null;
  prevTimestampMs: number | null;
  activeRep: ActiveRepBuffer | null;
  reps: FormRepAnalysis[];
  wave: FormWavePoint[];
}

export function getFormExerciseSpec(id: FormScanExerciseId): FormExerciseSpec {
  return FORM_SCAN_EXERCISES.find((item) => item.id === id) ?? SQUAT_SPEC;
}
