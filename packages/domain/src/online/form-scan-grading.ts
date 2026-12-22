import type {
  ActiveRepBuffer,
  FormCheckItem,
  FormCheckStatus,
  FormExerciseSpec,
  FormRepAnalysis,
  FormScanReport,
  FormScanSessionState,
  FormStrengthItem,
} from "./form-scan-specs";

const TEN = 10;
const HUNDRED = 100;
const HALF = 2;
const MS_PER_SEC = 1000;
const MIN_PHASE_SEC = 0.2;
const MIN_DURATION_SEC = 0.5;
const MIN_REP1_SPEED = 0.05;
const TORSO_WARN_MARGIN = 8;
const SYMMETRY_WARN_MARGIN = 4;
const TEMPO_WARN_MARGIN = 0.35;
const FATIGUE_WARN_PCT = 15;
const FATIGUE_FAULT_PCT = 25;
const SCORE_MAX = 100;
const SCORE_MIN = 45;
const WARN_PENALTY = 6;
const FAULT_PENALTY = 14;
const GREAT_SCORE_THRESHOLD = 88;
const GOOD_SCORE_THRESHOLD = 75;
const MAX_TIPS = 3;
const FAULT_SEVERITY = 2;

function round1(value: number): number {
  return Math.round(value * TEN) / TEN;
}

function round2(value: number): number {
  return Math.round(value * HUNDRED) / HUNDRED;
}

function evaluateStatus(
  value: number,
  ideal: number,
  warn: number,
  higherIsBetter: boolean,
): FormCheckStatus {
  if (higherIsBetter) {
    if (value >= ideal) return "pass";
    return value >= warn ? "warn" : "fault";
  }
  if (value <= ideal) return "pass";
  return value <= warn ? "warn" : "fault";
}

function buildDepthAndTorsoChecks(
  ex: FormExerciseSpec,
  buf: ActiveRepBuffer,
): readonly FormCheckItem[] {
  const inverted = ex.invertedDirection === true;
  const depthStatus = evaluateStatus(
    buf.extremeAngleDeg,
    ex.idealDepthDeg,
    ex.warnDepthDeg,
    inverted,
  );
  const torsoStatus = evaluateStatus(
    buf.maxTorsoLeanDeg,
    ex.maxTorsoLeanDeg,
    ex.maxTorsoLeanDeg + TORSO_WARN_MARGIN,
    false,
  );
  return [
    {
      key: "depth",
      labelAr: inverted ? "اكتمال القفل العلوي" : "عمق المدى الحركي",
      valueAr: `${String(Math.round(buf.extremeAngleDeg))}°`,
      standardAr: inverted ? `≥ ${String(ex.idealDepthDeg)}°` : `≤ ${String(ex.idealDepthDeg)}°`,
      status: depthStatus,
      tipAr: inverted
        ? "أكمل امتداد المرفق للأعلى في نهاية كل دفعة دون تقوّس الظهر."
        : "عمّق النزول قليلاً بتحكم حتى تصل للمدى الحركي المثالي قبل الصعود.",
    },
    {
      key: "torso",
      labelAr: ex.id === "pushup" ? "استقامة خط الجسم" : "ثبات واستقامة الجذع",
      valueAr: `${String(Math.round(buf.maxTorsoLeanDeg))}°`,
      standardAr: `≤ ${String(ex.maxTorsoLeanDeg)}°`,
      status: torsoStatus,
      tipAr:
        ex.id === "pushup"
          ? "شدّ البطن والأرداف لمنع هبوط أسفل الظهر أثناء الضغط."
          : "ارفع صدرك للأمام وشدّ عضلات الجذع لتقليل الميل الأمامي.",
    },
  ];
}

function buildTempoAndSpeedChecks(
  ex: FormExerciseSpec,
  repNumber: number,
  buf: ActiveRepBuffer,
  descentSec: number,
  peakSpeedMs: number,
  speedDropPctVsRep1: number,
): readonly FormCheckItem[] {
  const tempoStatus = evaluateStatus(
    descentSec,
    ex.minControlledDescentSec,
    ex.minControlledDescentSec - TEMPO_WARN_MARGIN,
    true,
  );
  const symStatus = evaluateStatus(
    buf.maxSymmetryTiltDeg,
    ex.maxSymmetryTiltDeg,
    ex.maxSymmetryTiltDeg + SYMMETRY_WARN_MARGIN,
    false,
  );
  const speedStatus = evaluateStatus(
    speedDropPctVsRep1,
    FATIGUE_WARN_PCT - 1,
    FATIGUE_FAULT_PCT - 1,
    false,
  );
  return [
    {
      key: "tempo",
      labelAr: "تحكم النزول (الإيقاع)",
      valueAr: `${String(descentSec)} ث`,
      standardAr: `≥ ${String(ex.minControlledDescentSec)} ث`,
      status: tempoStatus,
      tipAr: "أبطئ مرحلة النزول لتستغرق 1.5–2 ثانية لزيادة التحفيز العضلي وحماية المفاصل.",
    },
    {
      key: "symmetry",
      labelAr: "توازن الكتفين والورك",
      valueAr: `${String(Math.round(buf.maxSymmetryTiltDeg))}°`,
      standardAr: `≤ ${String(ex.maxSymmetryTiltDeg)}°`,
      status: symStatus,
      tipAr: "وزّع الوزن بالتساوي على الجانبين وحافظ على استواء الكتفين والورك.",
    },
    {
      key: "velocity",
      labelAr: "ثبات السرعة والإرهاق",
      valueAr:
        repNumber === 1 ? `${String(peakSpeedMs)} م/ث` : `تراجع ${String(speedDropPctVsRep1)}%`,
      standardAr: `تراجع < ${String(FATIGUE_WARN_PCT)}%`,
      status: speedStatus,
      tipAr:
        "انخفاض السرعة يتجاوز 15% — خذ راحة 90 ثانية قبل الجولة التالية للحفاظ على جودة التقنية.",
    },
  ];
}

export function gradeRep(
  exercise: FormExerciseSpec,
  repNumber: number,
  buf: ActiveRepBuffer,
  endedAtMs: number,
  rep1PeakSpeedMs: number | null,
): FormRepAnalysis {
  const bottomAt = buf.bottomAtMs ?? (buf.startedAtMs + endedAtMs) / HALF;
  const descentSec = Math.max(MIN_PHASE_SEC, round1((bottomAt - buf.startedAtMs) / MS_PER_SEC));
  const ascentSec = Math.max(MIN_PHASE_SEC, round1((endedAtMs - bottomAt) / MS_PER_SEC));
  const peakSpeedMs = round2(buf.peakSpeedMs);
  const avgSpeedMs =
    buf.speedSamples.length > 0
      ? round2(buf.speedSamples.reduce((sum, v) => sum + v, 0) / buf.speedSamples.length)
      : peakSpeedMs;
  const speedDropPctVsRep1 =
    rep1PeakSpeedMs !== null && rep1PeakSpeedMs > MIN_REP1_SPEED
      ? Math.max(0, Math.round(((rep1PeakSpeedMs - peakSpeedMs) / rep1PeakSpeedMs) * HUNDRED))
      : 0;
  const checks = [
    ...buildDepthAndTorsoChecks(exercise, buf),
    ...buildTempoAndSpeedChecks(
      exercise,
      repNumber,
      buf,
      descentSec,
      peakSpeedMs,
      speedDropPctVsRep1,
    ),
  ];

  let score = SCORE_MAX;
  for (const item of checks) {
    if (item.status === "warn") score -= WARN_PENALTY;
    if (item.status === "fault") score -= FAULT_PENALTY;
  }
  return {
    repNumber,
    score: Math.max(SCORE_MIN, Math.min(SCORE_MAX, score)),
    descentSec,
    ascentSec,
    peakSpeedMs,
    avgSpeedMs,
    speedDropPctVsRep1,
    extremeAngleDeg: Math.round(buf.extremeAngleDeg),
    lockoutAngleDeg: Math.round(buf.lockoutAngleDeg),
    maxTorsoLeanDeg: Math.round(buf.maxTorsoLeanDeg),
    maxSymmetryTiltDeg: Math.round(buf.maxSymmetryTiltDeg),
    checks,
  };
}

function summarizeReportNarrative(
  exerciseNameAr: string,
  totalReps: number,
  averageScore: number,
): string {
  if (totalReps === 0) {
    return "لم يتم رصد تكرارات مكتملة بعد — تأكد من ظهور الجسم بالكامل وتنفيذ تكرار واحد على الأقل بمدى كامل.";
  }
  if (averageScore >= GREAT_SCORE_THRESHOLD) {
    return `أداء ممتاز في ${exerciseNameAr} بمتوسط ${String(averageScore)}/100 عبر ${String(totalReps)} تكرارات، مع تحكم واضح وتوازن قوي.`;
  }
  if (averageScore >= GOOD_SCORE_THRESHOLD) {
    return `أداء جيد في ${exerciseNameAr} بمتوسط ${String(averageScore)}/100 — ضبط النقاط المحددة أدناه سيرفع كفاءة التمرين ويقلل الإجهاد.`;
  }
  return `متوسط الأداء ${String(averageScore)}/100 عبر ${String(totalReps)} تكرارات — ركّز على إبطاء النزول وتصحيح الزوايا قبل زيادة الوزن.`;
}

interface TipEntry {
  count: number;
  tipAr: string;
  severity: number;
}

interface StrengthEntry {
  labelAr: string;
  resultAr: string;
  standardAr: string;
  passes: number;
}

function recordCheckFinding(
  chk: FormCheckItem,
  tipBucket: Map<string, TipEntry>,
  strengthBucket: Map<string, StrengthEntry>,
) {
  if (chk.status === "pass") {
    const prev = strengthBucket.get(chk.key);
    strengthBucket.set(chk.key, {
      labelAr: chk.labelAr,
      resultAr: chk.valueAr,
      standardAr: chk.standardAr,
      passes: (prev?.passes ?? 0) + 1,
    });
    return;
  }
  const prev = tipBucket.get(chk.key);
  const severity = chk.status === "fault" ? FAULT_SEVERITY : 1;
  tipBucket.set(chk.key, {
    count: (prev?.count ?? 0) + 1,
    tipAr: chk.tipAr,
    severity: Math.max(prev?.severity ?? 0, severity),
  });
}

function collectFindings(reps: readonly FormRepAnalysis[]) {
  let faultCount = 0;
  let warnCount = 0;
  const tipBucket = new Map<string, TipEntry>();
  const strengthBucket = new Map<string, StrengthEntry>();
  for (const rep of reps) {
    for (const chk of rep.checks) {
      if (chk.status === "fault") faultCount += 1;
      if (chk.status === "warn") warnCount += 1;
      recordCheckFinding(chk, tipBucket, strengthBucket);
    }
  }
  return { faultCount, warnCount, tipBucket, strengthBucket };
}

function defaultTips(totalReps: number): readonly string[] {
  return totalReps > 0
    ? [
        "حافظ على نفس إيقاع النزول المتحكم في الجلسة القادمة.",
        "يمكنك زيادة الصعوبة تدريجياً (+2.5% حمل أو +2 تكرار) مع ثبات التقنية.",
        "استمر بتصوير جولة واحدة أسبوعياً لمقارنة تطور السرعة والثبات.",
      ]
    : [
        "ضع الكاميرا بزاوية جانبية على بُعد 2–3 أمتار ليظهر جسمك بالكامل.",
        "نفّذ 3 إلى 5 تكرارات كاملة بتحكم واضح ليحسب المحرك التقييم والسرعة.",
        "تأكد من إضاءة جيدة وتباين واضح بين ملابسك والخلفية.",
      ];
}

export function finalizeFormScan(session: FormScanSessionState): FormScanReport {
  const durationSec =
    session.firstTimestampMs !== null && session.lastTimestampMs !== null
      ? Math.max(
          MIN_DURATION_SEC,
          round1((session.lastTimestampMs - session.firstTimestampMs) / MS_PER_SEC),
        )
      : 0;
  const totalReps = session.reps.length;
  const averageScore =
    totalReps > 0 ? Math.round(session.reps.reduce((s, r) => s + r.score, 0) / totalReps) : 0;
  const avgAscentSpeedMs =
    totalReps > 0 ? round2(session.reps.reduce((s, r) => s + r.avgSpeedMs, 0) / totalReps) : 0;
  const peakSpeedDropPct =
    totalReps > 1 ? Math.max(...session.reps.map((r) => r.speedDropPctVsRep1)) : 0;

  const { faultCount, warnCount, tipBucket, strengthBucket } = collectFindings(session.reps);
  const minPasses = Math.max(1, Math.ceil(totalReps / HALF));
  const strengths: FormStrengthItem[] = [...strengthBucket.values()]
    .filter((item) => item.passes >= minPasses)
    .map(({ labelAr, resultAr, standardAr }) => ({ labelAr, resultAr, standardAr }));
  const rankedTips = [...tipBucket.values()]
    .sort((a, b) => b.severity - a.severity || b.count - a.count)
    .slice(0, MAX_TIPS)
    .map((item) => item.tipAr);

  return {
    exerciseId: session.exercise.id,
    exerciseNameAr: session.exercise.nameAr,
    framesAnalyzed: session.framesAnalyzed,
    durationSec,
    totalReps,
    averageScore,
    avgAscentSpeedMs,
    peakSpeedDropPct,
    faultCount,
    warnCount,
    summaryAr: summarizeReportNarrative(session.exercise.nameAr, totalReps, averageScore),
    reps: [...session.reps],
    strengths,
    nextSessionTips: rankedTips.length > 0 ? rankedTips : defaultTips(totalReps),
    wave: [...session.wave],
  };
}
