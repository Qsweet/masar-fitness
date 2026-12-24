/**
 * محرك قياس نبض القلب وتقلّب النبض (HRV / RMSSD) عبر الكاميرا محلياً (rPPG — خوارزمية POS).
 * يعمل 100% داخل المتصفح على إشارات RGB من منطقة الجبهة والخدين بدون أي ساعة ذكية أو سيرفر.
 */

export interface RgbSample {
  readonly tMs: number;
  readonly r: number;
  readonly g: number;
  readonly b: number;
}

export type RppgReadinessBand = "prime" | "moderate" | "recover";

export interface RppgLiveSnapshot {
  readonly samplesCount: number;
  readonly progressPct: number;
  readonly signalQuality: number;
  readonly bpm: number | null;
  readonly statusAr: string;
  readonly waveform: readonly number[];
}

export interface RppgFinalReport {
  readonly bpm: number;
  readonly rmssdMs: number;
  readonly readinessScore: number;
  readonly band: RppgReadinessBand;
  readonly bandLabelAr: string;
  readonly signalQuality: number;
  readonly recommendationAr: string;
  readonly waveform: readonly number[];
  readonly capturedAtIso: string;
}

const MIN_BPM = 46;
const MAX_BPM = 175;
const SEC_PER_MIN = 60;
const MS_PER_SEC = 1000;
const MIN_SAMPLES_FOR_ESTIMATE = 75;
const TARGET_SAMPLES = 240;
const MIN_BRIGHTNESS = 40;
const MAX_BRIGHTNESS = 240;
const MAX_MOTION_JUMP = 16;
const MIN_SKIN_RB_DIFF = 10;
const WINDOW_SMOOTH = 3;
const MAX_WAVE_DISPLAY = 64;
const MIN_IBI_MS = 340;
const MAX_IBI_MS = 1300;
const MIN_IBI_COUNT = 3;
const MIN_RMSSD = 15;
const MAX_RMSSD = 120;
const PEAK_STD_FACTOR = 0.35;
const SQI_SCALE = 14;
const MIN_SQI_ACCEPT = 0.42;
const HUNDRED = 100;
const RGB_CHANNELS = 3;
const HRV_WEIGHT = 0.6;
const BPM_WEIGHT = 0.4;
const PRIME_SCORE = 80;
const MODERATE_SCORE = 60;
const RMSSD_HIGH = 65;
const RMSSD_LOW = 25;
const BPM_REST_IDEAL = 62;
const BPM_REST_HIGH = 92;
const TWO_PI = 2 * Math.PI;
const EPS = 1e-6;

function mean(values: readonly number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

function stdDev(values: readonly number[], avg: number): number {
  if (values.length < 2) return 0;
  const variance = values.reduce((sum, v) => sum + (v - avg) ** 2, 0) / values.length;
  return Math.sqrt(variance);
}

function extractPosSignal(samples: readonly RgbSample[]): number[] {
  const mR = Math.max(EPS, mean(samples.map((s) => s.r)));
  const mG = Math.max(EPS, mean(samples.map((s) => s.g)));
  const mB = Math.max(EPS, mean(samples.map((s) => s.b)));

  const s1: number[] = [];
  const s2: number[] = [];
  for (const s of samples) {
    const nr = s.r / mR - 1;
    const ng = s.g / mG - 1;
    const nb = s.b / mB - 1;
    s1.push(ng - nb);
    s2.push(ng + nb - 2 * nr);
  }
  const alpha = stdDev(s1, mean(s1)) / Math.max(EPS, stdDev(s2, mean(s2)));
  const raw = s1.map((v, i) => v + alpha * (s2[i] ?? 0));
  return raw.map((_, i) =>
    mean(raw.slice(Math.max(0, i - 1), Math.min(raw.length, i + WINDOW_SMOOTH - 1))),
  );
}

function estimateSpectralBpm(
  signal: readonly number[],
  samples: readonly RgbSample[],
): { bpm: number | null; sqi: number } {
  const avg = mean(signal);
  const centered = signal.map((v) => v - avg);
  const t0 = samples[0]?.tMs ?? 0;

  let bestPower = 0;
  let totalPower = EPS;
  let bestBpm: number | null = null;

  for (let bpm = MIN_BPM; bpm <= MAX_BPM; bpm += 1) {
    const freq = bpm / SEC_PER_MIN;
    let re = 0;
    let im = 0;
    for (let k = 0; k < centered.length; k += 1) {
      const tSec = ((samples[k]?.tMs ?? t0) - t0) / MS_PER_SEC;
      const angle = TWO_PI * freq * tSec;
      const val = centered[k] ?? 0;
      re += val * Math.cos(angle);
      im -= val * Math.sin(angle);
    }
    const power = re * re + im * im;
    totalPower += power;
    if (power > bestPower) {
      bestPower = power;
      bestBpm = bpm;
    }
  }
  const sqi = Math.min(1, Math.round((bestPower / totalPower) * SQI_SCALE * HUNDRED) / HUNDRED);
  return { bpm: sqi >= MIN_SQI_ACCEPT ? bestBpm : null, sqi };
}

function isLocalPeak(signal: readonly number[], i: number, threshold: number): boolean {
  const cur = signal[i] ?? 0;
  return cur > threshold && cur > (signal[i - 1] ?? 0) && cur >= (signal[i + 1] ?? 0);
}

function findPeakTimes(signal: readonly number[], samples: readonly RgbSample[]): number[] {
  const avg = mean(signal);
  const threshold = avg + stdDev(signal, avg) * PEAK_STD_FACTOR;
  const peaks: number[] = [];
  for (let i = 1; i < signal.length - 1; i += 1) {
    if (!isLocalPeak(signal, i, threshold)) continue;
    const tMs = samples[i]?.tMs ?? 0;
    const lastPeak = peaks[peaks.length - 1];
    if (lastPeak === undefined || tMs - lastPeak >= MIN_IBI_MS) peaks.push(tMs);
  }
  return peaks;
}

function estimateRmssdMs(signal: readonly number[], samples: readonly RgbSample[]): number | null {
  const peaks = findPeakTimes(signal, samples);
  const ibis: number[] = [];
  for (let i = 1; i < peaks.length; i += 1) {
    const diff = (peaks[i] ?? 0) - (peaks[i - 1] ?? 0);
    if (diff >= MIN_IBI_MS && diff <= MAX_IBI_MS) ibis.push(diff);
  }
  if (ibis.length < MIN_IBI_COUNT) return null;

  let sumSq = 0;
  for (let i = 1; i < ibis.length; i += 1) {
    const delta = (ibis[i] ?? 0) - (ibis[i - 1] ?? 0);
    sumSq += delta * delta;
  }
  const raw = Math.sqrt(sumSq / (ibis.length - 1));
  return Math.round(Math.min(MAX_RMSSD, Math.max(MIN_RMSSD, raw)));
}

export function validateRoiLighting(
  sample: RgbSample,
  prev: RgbSample | null,
): { ok: boolean; reasonAr: string } {
  const luma = (sample.r + sample.g + sample.b) / RGB_CHANNELS;
  if (luma < MIN_BRIGHTNESS)
    return { ok: false, reasonAr: "الإضاءة خافتة جداً — قرّب وجهك من مصدر ضوء أمامي" };
  if (luma > MAX_BRIGHTNESS)
    return { ok: false, reasonAr: "الإضاءة قوية جداً على الوجه — عدّل زاوية الضوء" };
  const looksLikeSkin =
    sample.r > sample.g && sample.r > sample.b && sample.r - sample.b >= MIN_SKIN_RB_DIFF;
  if (!looksLikeSkin)
    return { ok: false, reasonAr: "ضع جبهتك داخل الإطار الذهبي أمام الكاميرا بوضوح" };
  if (prev !== null && Math.abs(sample.g - prev.g) > MAX_MOTION_JUMP) {
    return { ok: false, reasonAr: "اثبت رأسك بهدوء بدون حركة أثناء القياس" };
  }
  return { ok: true, reasonAr: "إشارة ممتازة — تنفّس بهدوء واثبت..." };
}

function normalizeTail(signal: readonly number[]): number[] {
  const tail = signal.slice(-MAX_WAVE_DISPLAY);
  const maxAbs = Math.max(EPS, ...tail.map((v) => Math.abs(v)));
  return tail.map((v) => Math.round((v / maxAbs) * HUNDRED) / HUNDRED);
}

export function evaluateRppgBuffer(samples: readonly RgbSample[]): RppgLiveSnapshot {
  const progressPct = Math.min(HUNDRED, Math.round((samples.length / TARGET_SAMPLES) * HUNDRED));
  if (samples.length < MIN_SAMPLES_FOR_ESTIMATE) {
    return {
      samplesCount: samples.length,
      progressPct,
      signalQuality: 0,
      bpm: null,
      statusAr: "جارٍ التقاط إشارة النبض من الجبهة — اثبت بهدوء...",
      waveform: [],
    };
  }
  const signal = extractPosSignal(samples);
  const { bpm, sqi } = estimateSpectralBpm(signal, samples);
  const waveform = normalizeTail(signal);
  return {
    samplesCount: samples.length,
    progressPct,
    signalQuality: sqi,
    bpm,
    statusAr:
      bpm === null
        ? "الإشارة ضعيفة — اثبت رأسك وتأكد من إضاءة أمامية واضحة"
        : "جاري تثبيت القراءة الحيوية — استمر بالثبات...",
    waveform,
  };
}

function describeReadinessBand(readinessScore: number): {
  band: RppgReadinessBand;
  bandLabelAr: string;
  recommendationAr: string;
} {
  if (readinessScore >= PRIME_SCORE) {
    return {
      band: "prime",
      bandLabelAr: "جاهزية عالية للأداء القوي",
      recommendationAr:
        "جهازك العصبي مستشفٍ بقوة اليوم — انطلق بأعلى تركيز ويمكنك تطبيق التدرّج في الأحمال.",
    };
  }
  if (readinessScore >= MODERATE_SCORE) {
    return {
      band: "moderate",
      bandLabelAr: "جاهزية متوازنة لتمرين اليوم",
      recommendationAr:
        "استشفاء جيد — التزم بجولاتك المقررة بإيقاع 3-1-1 وراحة 60–90 ثانية بين الجولات.",
    };
  }
  return {
    band: "recover",
    bandLabelAr: "يُفضّل شدة خفيفة واستشفاء",
    recommendationAr:
      "مؤشر الإجهاد مرتفع قليلاً — ركّز اليوم على التقنية والمرونة وتقليل الشدة 20% مع نوم مبكر.",
  };
}

export function finalizeRppgReadiness(samples: readonly RgbSample[]): RppgFinalReport | null {
  if (samples.length < MIN_SAMPLES_FOR_ESTIMATE) return null;
  const signal = extractPosSignal(samples);
  const { bpm, sqi } = estimateSpectralBpm(signal, samples);
  if (bpm === null || sqi < MIN_SQI_ACCEPT) return null;

  const rmssdMs = estimateRmssdMs(signal, samples);
  if (rmssdMs === null) return null;

  const hrvScore = Math.max(
    0,
    Math.min(HUNDRED, ((rmssdMs - RMSSD_LOW) / (RMSSD_HIGH - RMSSD_LOW)) * HUNDRED),
  );
  const bpmScore = Math.max(
    0,
    Math.min(HUNDRED, ((BPM_REST_HIGH - bpm) / (BPM_REST_HIGH - BPM_REST_IDEAL)) * HUNDRED),
  );
  const readinessScore = Math.round(hrvScore * HRV_WEIGHT + bpmScore * BPM_WEIGHT);
  const desc = describeReadinessBand(readinessScore);

  return {
    bpm,
    rmssdMs,
    readinessScore,
    ...desc,
    signalQuality: sqi,
    waveform: normalizeTail(signal),
    capturedAtIso: new Date().toISOString(),
  };
}
