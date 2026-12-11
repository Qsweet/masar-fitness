import { POSE_LANDMARK, type PosePoint } from "./form-scan-specs";
import { horizontalTiltDeg, jointAngleDeg, verticalTiltDeg } from "./form-scan";
import type { FemaleStage, OnlineGender } from "./profile";

export type BodyScanView = "front" | "side";
export type FramingInstructionCode =
  | "no_body"
  | "step_back"
  | "step_closer"
  | "move_right"
  | "move_left"
  | "turn_sideways"
  | "hold_still";

export interface FramingCheckResult {
  readonly ready: boolean;
  readonly code: FramingInstructionCode;
  readonly cueAr: string;
  readonly voiceAr: string;
}

export interface PostureMetricItem {
  readonly key: string;
  readonly labelAr: string;
  readonly valueAr: string;
  readonly standardAr: string;
  readonly status: "pass" | "warn" | "fault";
  readonly noteAr: string;
}

export interface MusclePriorityItem {
  readonly areaAr: string;
  readonly reasonAr: string;
  readonly actionAr: string;
}

export interface BodyAssessmentReport {
  readonly overallScore: number;
  readonly postureGradeAr: string;
  readonly shoulderToHipRatio: number;
  readonly bodyShapeNoteAr: string;
  readonly metrics: readonly PostureMetricItem[];
  readonly musclePriorities: readonly MusclePriorityItem[];
  readonly correctiveTips: readonly string[];
  readonly summaryAr: string;
  readonly capturedAtIso: string;
}

const ZERO_PT: PosePoint = { x: 0, y: 0, visibility: 0 };
const MIN_LANDMARKS = 29;
const MIN_VIS = 0.35;
const MIN_BODY_SPAN = 0.42;
const MAX_BODY_SPAN = 0.86;
const MARGIN_TOP = 0.04;
const MARGIN_BOTTOM = 0.97;
const CENTER_TARGET = 0.5;
const CENTER_TOLERANCE = 0.14;
const SIDE_SHOULDER_WIDTH_MAX = 0.18;
const TEN = 10;
const HUNDRED = 100;
const HALF = 2;
const FULL_STRAIGHT = 180;
const SHOULDER_PASS = 3;
const SHOULDER_WARN = 6;
const HIP_PASS = 3;
const HIP_WARN = 6;
const KNEE_DEV_PASS = 8;
const KNEE_DEV_WARN = 14;
const HEAD_FWD_PASS = 12;
const HEAD_FWD_WARN = 22;
const TRUNK_PASS = 10;
const TRUNK_WARN = 18;
const SCORE_MAX = 100;
const SCORE_MIN = 50;
const WARN_DEDUCT = 7;
const FAULT_DEDUCT = 15;
const EXCELLENT_SCORE = 88;
const GOOD_SCORE = 75;
const MALE_V_RATIO = 1.32;
const FEMALE_BALANCE_RATIO = 1.08;
const MIN_HIP_WIDTH = 0.03;
const MAX_PRIORITIES = 3;

function pt(landmarks: readonly PosePoint[], idx: number): PosePoint {
  return landmarks[idx] ?? ZERO_PT;
}

function vis(p: PosePoint): number {
  return p.visibility ?? 1;
}

function round1(v: number): number {
  return Math.round(v * TEN) / TEN;
}

function round2(v: number): number {
  return Math.round(v * HUNDRED) / HUNDRED;
}

function statusFromThreshold(value: number, passMax: number, warnMax: number): "pass" | "warn" | "fault" {
  if (value <= passMax) return "pass";
  return value <= warnMax ? "warn" : "fault";
}

function checkDistanceAndVisibility(landmarks: readonly PosePoint[]): FramingCheckResult | null {
  const nose = pt(landmarks, POSE_LANDMARK.NOSE);
  const lSh = pt(landmarks, POSE_LANDMARK.LEFT_SHOULDER);
  const rSh = pt(landmarks, POSE_LANDMARK.RIGHT_SHOULDER);
  const lAnkle = pt(landmarks, POSE_LANDMARK.LEFT_ANKLE);
  const rAnkle = pt(landmarks, POSE_LANDMARK.RIGHT_ANKLE);

  const visibleCore = Math.min(vis(nose), vis(lSh), vis(rSh)) >= MIN_VIS;
  const anklesVisible = Math.max(vis(lAnkle), vis(rAnkle)) >= MIN_VIS;
  if (!visibleCore || !anklesVisible) {
    return {
      ready: false,
      code: "step_back",
      cueAr: "ارجع خطوة ورا عشان تبين رجليك ورأسك بالكامل",
      voiceAr: "ارجع خطوة ورا عشان يبين جسمك كامل",
    };
  }
  const lowestAnkleY = Math.max(lAnkle.y, rAnkle.y);
  const bodySpan = lowestAnkleY - nose.y;
  if (nose.y < MARGIN_TOP || lowestAnkleY > MARGIN_BOTTOM || bodySpan > MAX_BODY_SPAN) {
    return { ready: false, code: "step_back", cueAr: "قريب شوي — ارجع خطوة ورا", voiceAr: "قريب شوي، ارجع خطوة ورا" };
  }
  if (bodySpan < MIN_BODY_SPAN) {
    return { ready: false, code: "step_closer", cueAr: "بعيد شوي — قرّب خطوة للكاميرا", voiceAr: "بعيد شوي، قرّب خطوة للكاميرا" };
  }
  return null;
}

export function evaluateBodyFraming(
  landmarks: readonly PosePoint[] | null,
  view: BodyScanView,
  mirrored: boolean,
): FramingCheckResult {
  if (!landmarks || landmarks.length < MIN_LANDMARKS) {
    return {
      ready: false,
      code: "no_body",
      cueAr: "أرحب! أوقف قدام الكاميرا عشان أشوف جسمك كامل",
      voiceAr: "أرحب! أوقف قدام الكاميرا عشان أشوف جسمك كامل",
    };
  }
  const distanceIssue = checkDistanceAndVisibility(landmarks);
  if (distanceIssue) return distanceIssue;

  const lSh = pt(landmarks, POSE_LANDMARK.LEFT_SHOULDER);
  const rSh = pt(landmarks, POSE_LANDMARK.RIGHT_SHOULDER);
  const offset = (lSh.x + rSh.x) / HALF - CENTER_TARGET;
  if (Math.abs(offset) > CENTER_TOLERANCE) {
    const moveRight = mirrored ? offset > 0 : offset < 0;
    return moveRight
      ? { ready: false, code: "move_right", cueAr: "امشِ شوي لليمين عشان تتوسّط الكادر", voiceAr: "امشِ شوي لليمين" }
      : { ready: false, code: "move_left", cueAr: "امشِ شوي لليسار عشان تتوسّط الكادر", voiceAr: "امشِ شوي لليسار" };
  }
  if (view === "side" && Math.abs(lSh.x - rSh.x) > SIDE_SHOULDER_WIDTH_MAX) {
    return {
      ready: false,
      code: "turn_sideways",
      cueAr: "لفّ على جنبك 90 درجة عشان أشوف استقامة ظهرك ورقبتك",
      voiceAr: "لفّ على جنبك تسعين درجة عشان أشوف ظهرك",
    };
  }
  return {
    ready: true,
    code: "hold_still",
    cueAr: view === "front" ? "يا سلام عليك! اثبت شوي للّقطة الأمامية..." : "يا سلام عليك! اثبت شوي للّقطة الجانبية...",
    voiceAr: "يا سلام عليك، اثبت شوي كذا",
  };
}

function buildFrontMetrics(front: readonly PosePoint[]) {
  const lSh = pt(front, POSE_LANDMARK.LEFT_SHOULDER);
  const rSh = pt(front, POSE_LANDMARK.RIGHT_SHOULDER);
  const lHip = pt(front, POSE_LANDMARK.LEFT_HIP);
  const rHip = pt(front, POSE_LANDMARK.RIGHT_HIP);
  const lKnee = pt(front, POSE_LANDMARK.LEFT_KNEE);
  const rKnee = pt(front, POSE_LANDMARK.RIGHT_KNEE);
  const lAnkle = pt(front, POSE_LANDMARK.LEFT_ANKLE);
  const rAnkle = pt(front, POSE_LANDMARK.RIGHT_ANKLE);

  const shoulderTilt = horizontalTiltDeg(lSh, rSh);
  const hipTilt = horizontalTiltDeg(lHip, rHip);
  const leftLegDev = Math.abs(FULL_STRAIGHT - jointAngleDeg(lHip, lKnee, lAnkle));
  const rightLegDev = Math.abs(FULL_STRAIGHT - jointAngleDeg(rHip, rKnee, rAnkle));
  const kneeDev = round1(Math.max(leftLegDev, rightLegDev));

  const shoulderW = Math.abs(lSh.x - rSh.x);
  const hipW = Math.max(MIN_HIP_WIDTH, Math.abs(lHip.x - rHip.x));
  const ratio = round2(shoulderW / hipW);

  const metrics: PostureMetricItem[] = [
    {
      key: "shoulders",
      labelAr: "استواء الكتفين",
      valueAr: `${String(shoulderTilt)}°`,
      standardAr: `≤ ${String(SHOULDER_PASS)}°`,
      status: statusFromThreshold(shoulderTilt, SHOULDER_PASS, SHOULDER_WARN),
      noteAr: "توازن خط الكتفين يمنع التحميل غير المتكافئ في تمارين الجزء العلوي.",
    },
    {
      key: "pelvis",
      labelAr: "توازن الحوض والخصر",
      valueAr: `${String(hipTilt)}°`,
      standardAr: `≤ ${String(HIP_PASS)}°`,
      status: statusFromThreshold(hipTilt, HIP_PASS, HIP_WARN),
      noteAr: "ثبات الحوض أساس حماية أسفل الظهر وتوزيع القوة في الأرجل.",
    },
    {
      key: "knees",
      labelAr: "محاذاة الركبتين والساقين",
      valueAr: `${String(kneeDev)}°`,
      standardAr: `≤ ${String(KNEE_DEV_PASS)}°`,
      status: statusFromThreshold(kneeDev, KNEE_DEV_PASS, KNEE_DEV_WARN),
      noteAr: "استقامة الركبة مع الورك والكاحل ترفع أمان السكوات واللانجز.",
    },
  ];
  return { metrics, ratio };
}

function buildSideMetrics(side: readonly PosePoint[] | null): readonly PostureMetricItem[] {
  if (!side || side.length < MIN_LANDMARKS) return [];
  const useLeft = vis(pt(side, POSE_LANDMARK.LEFT_SHOULDER)) >= vis(pt(side, POSE_LANDMARK.RIGHT_SHOULDER));
  const nose = pt(side, POSE_LANDMARK.NOSE);
  const shoulder = pt(side, useLeft ? POSE_LANDMARK.LEFT_SHOULDER : POSE_LANDMARK.RIGHT_SHOULDER);
  const hip = pt(side, useLeft ? POSE_LANDMARK.LEFT_HIP : POSE_LANDMARK.RIGHT_HIP);

  const headForward = verticalTiltDeg(nose, shoulder);
  const trunkTilt = verticalTiltDeg(shoulder, hip);

  return [
    {
      key: "head",
      labelAr: "استقامة الرأس والرقبة (جانبي)",
      valueAr: `${String(headForward)}°`,
      standardAr: `≤ ${String(HEAD_FWD_PASS)}°`,
      status: statusFromThreshold(headForward, HEAD_FWD_PASS, HEAD_FWD_WARN),
      noteAr: "تقدم الرأس للأمام شائع مع الجلوس المكتبي ويُصحَّح بتقوية أعلى الظهر.",
    },
    {
      key: "trunk",
      labelAr: "استقامة العمود الفقري والجذع",
      valueAr: `${String(trunkTilt)}°`,
      standardAr: `≤ ${String(TRUNK_PASS)}°`,
      status: statusFromThreshold(trunkTilt, TRUNK_PASS, TRUNK_WARN),
      noteAr: "توازن الجذع العمودي يقلل إجهاد الفقرات القطنية ويحسن شكل القوام.",
    },
  ];
}

function needsAttention(byKey: Map<string, PostureMetricItem>, keys: readonly string[]): boolean {
  return keys.some((k) => {
    const status = byKey.get(k)?.status;
    return status === "warn" || status === "fault";
  });
}

function buildMusclePriorities(
  metrics: readonly PostureMetricItem[],
  gender: OnlineGender,
  femaleStage: FemaleStage,
): readonly MusclePriorityItem[] {
  const list: MusclePriorityItem[] = [];
  const byKey = new Map(metrics.map((m) => [m.key, m]));
  if (needsAttention(byKey, ["head", "shoulders"])) {
    list.push({ areaAr: "أعلى الظهر والكتف الخلفي", reasonAr: "تحسين استقامة الكتفين وتقليل انحناء الرقبة.", actionAr: "أضف 3 جولات سحب أفقي وتمارين فتح الصدر في بداية الجلسة." });
  }
  if (needsAttention(byKey, ["pelvis", "trunk"])) {
    const pregnant = femaleStage === "pregnant";
    list.push({
      areaAr: pregnant ? "ثبات الحوض والتنفس العميق" : "عضلات الجذع والأرداف",
      reasonAr: "تثبيت الحوض وحماية أسفل الظهر أثناء الحركة اليومية.",
      actionAr: pregnant ? "ركّز على تمارين ثبات الحوض اللطيفة والتنفس البطني دون ضغط على البطن." : "فعّل تمارين البلانك وجسر الأرداف 3 مرات أسبوعياً.",
    });
  }
  if (needsAttention(byKey, ["knees"])) {
    list.push({ areaAr: "ثبات الركبة والورك الجانبي", reasonAr: "تحسين محاذاة الساقين ومنع ميلان الركبة للداخل.", actionAr: "أضف تمارين تفعيل الورك الجانبي قبل السكوات واللانجز." });
  }
  if (list.length < MAX_PRIORITIES) {
    list.push({
      areaAr: gender === "female" ? "تناسق الجزء السفلي وشدّ القوام" : "بناء الإطار العلوي وتوازن القوة",
      reasonAr: "تعزيز التناسق العضلي العام ورفع معدل الحرق اليومي.",
      actionAr: "التزم بإيقاع 3-1-1 مع تدرّج أسبوعي في الجولات.",
    });
  }
  return list.slice(0, MAX_PRIORITIES);
}

function scoreMetrics(metrics: readonly PostureMetricItem[]): number {
  let score = SCORE_MAX;
  for (const m of metrics) {
    if (m.status === "warn") score -= WARN_DEDUCT;
    if (m.status === "fault") score -= FAULT_DEDUCT;
  }
  return Math.max(SCORE_MIN, Math.min(SCORE_MAX, score));
}

export function analyzeBodyAssessment(params: {
  readonly frontLandmarks: readonly PosePoint[];
  readonly sideLandmarks?: readonly PosePoint[] | null | undefined;
  readonly gender?: OnlineGender | undefined;
  readonly femaleStage?: FemaleStage | undefined;
}): BodyAssessmentReport {
  const gender = params.gender ?? "male";
  const femaleStage = params.femaleStage ?? "standard";
  const { metrics: frontMetrics, ratio } = buildFrontMetrics(params.frontLandmarks);
  const metrics = [...frontMetrics, ...buildSideMetrics(params.sideLandmarks ?? null)];
  const overallScore = scoreMetrics(metrics);
  const postureGradeAr = overallScore >= EXCELLENT_SCORE
    ? "تناسق قوامي ممتاز"
    : overallScore >= GOOD_SCORE ? "تناسق جيد مع فرص تحسين محددة" : "يحتاج برنامجاً تصحيحياً قبل رفع الأوزان";
  const targetRatio = gender === "female" ? FEMALE_BALANCE_RATIO : MALE_V_RATIO;
  const bodyShapeNoteAr = ratio >= targetRatio
    ? `نسبة الكتفين إلى الورك (${String(ratio)}) تعكس إطاراً علوياً متناسقاً — حافظ على توازن الجزء السفلي والجذع.`
    : `نسبة الكتفين إلى الورك (${String(ratio)}) تشير لفرصة رائعة لتعزيز شدّ وتقوية الجزء العلوي والكتفين لإبراز التناسق.`;
  const musclePriorities = buildMusclePriorities(metrics, gender, femaleStage);

  return {
    overallScore,
    postureGradeAr,
    shoulderToHipRatio: ratio,
    bodyShapeNoteAr,
    metrics,
    musclePriorities,
    correctiveTips: musclePriorities.map((item) => `${item.areaAr}: ${item.actionAr}`),
    summaryAr: `تم اكتمال تقييم خط الأساس (اليوم 1) بدرجة تناسق ${String(overallScore)}/100 — تم تحديد ${String(musclePriorities.length)} أولويات عضلية لبدء برنامجك بدقة.`,
    capturedAtIso: new Date().toISOString(),
  };
}
