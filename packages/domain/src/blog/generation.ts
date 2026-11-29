import { formatZonedDateTime, parseZonedDateTime } from "../zoned-time";

/**
 * إعدادات خط توليد المقالات (القرار 125). الخط نفسه في المرحلة التالية؛ هنا السقف والوتيرة وحالة التشغيل
 * فقط. التكلفة سنتات دولار بأعداد صحيحة (تكلفة مزوّد لا مال عميل). السقف لا يتجاوز ميزانية المالك
 * (150 دولارًا شهريًا) إلا بتعديل هذا الثابت بأمره، والخط يتوقف عند بلوغه.
 */
export const MAX_MONTHLY_CAP_CENTS = 15_000;
/** طول «YYYY-MM» في صيغة الوقت المحلي. */
const MONTH_PREFIX = 7;
export const DEFAULT_MONTHLY_CAP_CENTS = MAX_MONTHLY_CAP_CENTS;
/** مسودات في الأسبوع: البداية 2–3 أسبوعيًا بقرار المالك، والحد الأعلى مسودة يوميًا. */
export const DEFAULT_WEEKLY_CADENCE = 3;
export const MIN_WEEKLY_CADENCE = 1;
export const MAX_WEEKLY_CADENCE = 7;

export const GENERATION_RUN_STATUSES = [
  "queued",
  "running",
  "succeeded",
  "failed",
  "stopped",
] as const;
export type GenerationRunStatus = (typeof GENERATION_RUN_STATUSES)[number];

export interface GenerationSettings {
  readonly monthlyCapCents: number;
  readonly weeklyCadence: number;
  /** ترجمة إنجليزية مع العربية (القرار 132)؛ الافتراضي العربية وحدها */
  readonly includeEnglish: boolean;
}

export const DEFAULT_GENERATION_SETTINGS: GenerationSettings = {
  monthlyCapCents: DEFAULT_MONTHLY_CAP_CENTS,
  weeklyCadence: DEFAULT_WEEKLY_CADENCE,
  includeEnglish: false,
};

export function isCapCents(value: number): boolean {
  return Number.isInteger(value) && value >= 0 && value <= MAX_MONTHLY_CAP_CENTS;
}

export function isWeeklyCadence(value: number): boolean {
  return Number.isInteger(value) && value >= MIN_WEEKLY_CADENCE && value <= MAX_WEEKLY_CADENCE;
}

export type PipelineState = "no_key" | "cap_reached" | "ready";

/** هل يجوز تشغيل دورة الآن؟ بلا مفتاح على الخادم: مطفأ. بلغ الإنفاق السقف: متوقف حتى الشهر التالي. */
export function pipelineState(input: {
  readonly keyConfigured: boolean;
  readonly capCents: number;
  readonly spentCents: number;
}): PipelineState {
  if (!input.keyConfigured) {
    return "no_key";
  }
  return input.spentCents >= input.capCents ? "cap_reached" : "ready";
}

/** ما بقي من السقف هذا الشهر (لا سالب). */
export function remainingCents(capCents: number, spentCents: number): number {
  return Math.max(0, capCents - spentCents);
}

/** أول لحظة في شهر النادي الحالي: الإنفاق «هذا الشهر» يُعدّ من منتصف ليل اليوم الأول بمنطقته. */
export function clubMonthStart(now: Date, timeZone: string): Date {
  const month = formatZonedDateTime(now, timeZone).slice(0, MONTH_PREFIX);
  const start = parseZonedDateTime(`${month}-01T00:00`, timeZone);
  if (!start.ok) {
    throw start.error;
  }
  return start.value;
}

export function isGenerationRunStatus(value: unknown): value is GenerationRunStatus {
  return GENERATION_RUN_STATUSES.some((status) => status === value);
}

const CENTS_PER_DOLLAR = 100;
const CENT_DIGITS = 2;

/** سنتات صحيحة بالدولار للعرض («‎$150.00‎») بالقسمة الصحيحة والباقي، بلا عدد عشري. */
export function formatUsdCents(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const absolute = Math.abs(cents);
  const whole = Math.trunc(absolute / CENTS_PER_DOLLAR).toLocaleString("en-US");
  const rest = String(absolute % CENTS_PER_DOLLAR).padStart(CENT_DIGITS, "0");
  return `${sign}$${whole}.${rest}`;
}
