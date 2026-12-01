export type LoadBand = "low" | "optimal" | "high";
export type RecoveryBand = "ready" | "good" | "caution";

export interface LoggedSetMetric {
  readonly reps: number;
  readonly weightTenths: number;
  readonly rpe: number;
  /** عدد الأيام منذ تسجيل الجولة (0 = اليوم، 1 = أمس، ... 6 = قبل 6 أيام) */
  readonly daysAgo: number;
}

export interface ReadinessInput {
  readonly sleepHours: number;
  /** مستوى الإجهاد العضلي من 1 (خفيف جدًا) إلى 5 (مرتفع) */
  readonly soreness: number;
  /** مستوى الطاقة من 1 (منخفض) إلى 5 (مرتفع) */
  readonly energy: number;
}

export interface DigitalTwinMetrics {
  readonly acuteLoad: number;
  readonly acuteBand: LoadBand;
  readonly sevenDayLoad: number;
  readonly sevenDayBand: LoadBand;
  readonly trainingImpact: number;
  readonly recoveryScore: number;
  readonly recoveryBand: RecoveryBand;
  readonly muscleSegments: number;
  readonly sleepHours: number;
}

const MAX_LOAD = 1000;
const ACUTE_DAYS_WINDOW = 2;
const SEVEN_DAY_WINDOW = 7;
const TENTHS_PER_KG = 10;
const BODYWEIGHT_BASE_KG = 20;
const SET_LOAD_DIVISOR = 12;

const HIGH_LOAD_THRESHOLD = 720;
const OPTIMAL_LOAD_THRESHOLD = 320;

const MIN_SLEEP = 3;
const MAX_SLEEP = 12;
const OPTIMAL_SLEEP = 8;
const MIN_SCALE = 1;
const MAX_SCALE = 5;

const SLEEP_WEIGHT = 45;
const ENERGY_WEIGHT = 30;
const SORENESS_WEIGHT = 25;
const FULL_PERCENT = 100;
const MIN_RECOVERY = 20;
const MAX_RECOVERY = 98;
const READY_THRESHOLD = 78;
const GOOD_THRESHOLD = 55;
const SEGMENTS_COUNT = 5;
const IMPACT_BASE = 1.2;
const IMPACT_SCALE = 250;
const MAX_IMPACT = 5;
const DECIMAL_SCALE = 10;

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function classifyLoad(load: number): LoadBand {
  if (load >= HIGH_LOAD_THRESHOLD) return "high";
  if (load >= OPTIMAL_LOAD_THRESHOLD) return "optimal";
  return "low";
}

function classifyRecovery(score: number): RecoveryBand {
  if (score >= READY_THRESHOLD) return "ready";
  if (score >= GOOD_THRESHOLD) return "good";
  return "caution";
}

function setScore(set: LoggedSetMetric): number {
  const effectiveKg = BODYWEIGHT_BASE_KG + set.weightTenths / TENTHS_PER_KG;
  return (set.reps * effectiveKg * set.rpe) / SET_LOAD_DIVISOR;
}

/**
 * يحسب مؤشرات التوأم الرقمي (الحمل الحاد، حمل 7 أيام، أثر التمرين، ومؤشر التعافي)
 * بحسابات حتمية خالصة من الجولات المسجّلة وتقييم الجاهزية الصباحي.
 */
export function computeDigitalTwin(
  sets: readonly LoggedSetMetric[],
  readiness: ReadinessInput | null,
): DigitalTwinMetrics {
  let acuteRaw = 0;
  let sevenDayRaw = 0;
  for (const set of sets) {
    if (set.daysAgo < 0 || set.daysAgo >= SEVEN_DAY_WINDOW) continue;
    const score = setScore(set);
    sevenDayRaw += score;
    if (set.daysAgo <= ACUTE_DAYS_WINDOW) {
      acuteRaw += score;
    }
  }
  const acuteLoad = Math.round(clamp(acuteRaw, 0, MAX_LOAD));
  const sevenDayLoad = Math.round(clamp(sevenDayRaw, 0, MAX_LOAD));
  const rawImpact = clamp(IMPACT_BASE + acuteLoad / IMPACT_SCALE, IMPACT_BASE, MAX_IMPACT);
  const trainingImpact = Math.round(rawImpact * DECIMAL_SCALE) / DECIMAL_SCALE;

  const sleepHours =
    readiness === null ? OPTIMAL_SLEEP : clamp(readiness.sleepHours, MIN_SLEEP, MAX_SLEEP);
  const energy = readiness === null ? MAX_SCALE - 1 : clamp(readiness.energy, MIN_SCALE, MAX_SCALE);
  const soreness = readiness === null ? 2 : clamp(readiness.soreness, MIN_SCALE, MAX_SCALE);

  const sleepRatio = clamp(sleepHours / OPTIMAL_SLEEP, 0, 1);
  const energyRatio = (energy - MIN_SCALE) / (MAX_SCALE - MIN_SCALE);
  const freshnessRatio = (MAX_SCALE - soreness) / (MAX_SCALE - MIN_SCALE);
  const rawRecovery =
    sleepRatio * SLEEP_WEIGHT + energyRatio * ENERGY_WEIGHT + freshnessRatio * SORENESS_WEIGHT;
  const recoveryScore = Math.round(clamp(rawRecovery, MIN_RECOVERY, MAX_RECOVERY));
  const muscleSegments = Math.max(
    1,
    Math.min(SEGMENTS_COUNT, Math.round((recoveryScore / FULL_PERCENT) * SEGMENTS_COUNT)),
  );

  return {
    acuteLoad,
    acuteBand: classifyLoad(acuteLoad),
    sevenDayLoad,
    sevenDayBand: classifyLoad(sevenDayLoad),
    trainingImpact,
    recoveryScore,
    recoveryBand: classifyRecovery(recoveryScore),
    muscleSegments,
    sleepHours: Math.round(sleepHours * DECIMAL_SCALE) / DECIMAL_SCALE,
  };
}
