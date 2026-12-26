import "server-only";
import { z } from "zod";
import { questions, type Answers } from "@/features/online/model";
import { logger } from "../logger";
import { reveal } from "./vault";

const answersSchema = z.partialRecord(
  z.enum(questions),
  z.union([z.string(), z.array(z.string())]),
);

const MIN_PROFILE_WEIGHT = 30;
const MAX_PROFILE_WEIGHT = 250;
const MIN_PROFILE_DAYS = 2;
const MAX_PROFILE_DAYS = 7;

const MAX_SCAN_SCORE = 100;
const MAX_SCAN_TEXT = 120;
const MAX_SCAN_RATIO = 4;
const MAX_SCAN_REPS = 200;
const MAX_COACH_NOTE = 600;
const MAX_COACH_NAME = 80;
const MIN_RPPG_BPM = 35;
const MAX_RPPG_BPM = 220;
const MAX_RPPG_HRV = 250;
const MAX_SHOPPING_ITEMS = 60;
const MAX_NPS_SCORE = 10;
const MAX_NPS_NOTE = 400;
const MAX_FREEZE_DAYS = 30;

export const savedBodyScanSchema = z.object({
  overallScore: z.number().min(0).max(MAX_SCAN_SCORE),
  postureGradeAr: z.string().min(1).max(MAX_SCAN_TEXT),
  shoulderToHipRatio: z.number().min(0).max(MAX_SCAN_RATIO),
  topPriorityAr: z.string().min(1).max(MAX_SCAN_TEXT),
  capturedAtIso: z.string().min(1).max(MAX_SCAN_TEXT),
});

export const savedFormScanSchema = z.object({
  exerciseNameAr: z.string().min(1).max(MAX_SCAN_TEXT),
  averageScore: z.number().min(0).max(MAX_SCAN_SCORE),
  totalReps: z.number().int().min(0).max(MAX_SCAN_REPS),
  peakSpeedDropPct: z.number().min(0).max(MAX_SCAN_SCORE),
  capturedAtIso: z.string().min(1).max(MAX_SCAN_TEXT),
});

export const savedRppgScanSchema = z.object({
  bpm: z.number().min(MIN_RPPG_BPM).max(MAX_RPPG_BPM),
  hrvMs: z.number().min(0).max(MAX_RPPG_HRV).nullable(),
  readinessLabelAr: z.string().min(1).max(MAX_SCAN_TEXT),
  capturedAtIso: z.string().min(1).max(MAX_SCAN_TEXT),
});

export const freezeRequestSchema = z.object({
  days: z.number().int().min(1).max(MAX_FREEZE_DAYS),
  reasonAr: z.string().min(1).max(MAX_SCAN_TEXT),
  requestedAtIso: z.string().min(1).max(MAX_SCAN_TEXT),
  status: z.enum(["active", "resumed"]),
  /**
   * أغلق المشترك بطاقة الطلب القديم ولم يستأنف به شيئًا. حقل مستقل لا قيمة جديدة في `status`: الإصدار السابق
   * يرفض القيمة المجهولة فيتعذر عليه قراءة الملف كله إن تراجعنا إليه، ويتجاهل الحقل المجهول.
   */
  dismissedAtIso: z.string().min(1).max(MAX_SCAN_TEXT).optional(),
});

export const npsFeedbackSchema = z.object({
  score: z.number().int().min(1).max(MAX_NPS_SCORE),
  noteAr: z.string().max(MAX_NPS_NOTE).optional(),
  submittedAtIso: z.string().min(1).max(MAX_SCAN_TEXT),
});

export const coachScanReviewSchema = z.object({
  noteAr: z.string().min(1).max(MAX_COACH_NOTE),
  reviewedByName: z.string().min(1).max(MAX_COACH_NAME),
  reviewedAtIso: z.string().min(1).max(MAX_SCAN_TEXT),
});

export type SavedBodyScan = z.infer<typeof savedBodyScanSchema>;
export type SavedFormScan = z.infer<typeof savedFormScanSchema>;
export type SavedRppgScan = z.infer<typeof savedRppgScanSchema>;
export type FreezeRequestMeta = z.infer<typeof freezeRequestSchema>;
export type NpsFeedbackMeta = z.infer<typeof npsFeedbackSchema>;
export type CoachScanReview = z.infer<typeof coachScanReviewSchema>;

const extendedProfileSchema = z.object({
  gender: z.enum(["male", "female"]).optional(),
  ageBracket: z.enum(["18_30", "31_45", "46_plus"]).optional(),
  dailyActivity: z.enum(["desk", "moderate", "active"]).optional(),
  femaleStage: z.enum(["standard", "pregnant", "postpartum_nursing"]).optional(),
  /** ما اختاره المشترك بنفسه في محرر الحساب، ليُفرَّق عن القيم التي كانت تُحفظ افتراضيًا (القرار 145). */
  confirmedInputs: z
    .array(z.enum(["ageBracket", "dailyActivity"]))
    .readonly()
    .optional(),
  goalId: z.enum(["fat_loss", "muscle", "strength", "recovery"]).optional(),
  initialWeightKg: z.number().min(MIN_PROFILE_WEIGHT).max(MAX_PROFILE_WEIGHT).optional(),
  daysPerWeek: z.number().int().min(MIN_PROFILE_DAYS).max(MAX_PROFILE_DAYS).optional(),
  bodyScanBaseline: savedBodyScanSchema.optional(),
  bodyScanLatest: savedBodyScanSchema.optional(),
  lastFormScan: savedFormScanSchema.optional(),
  lastRppgScan: savedRppgScanSchema.optional(),
  shoppingChecked: z
    .array(z.string().min(1).max(MAX_SCAN_TEXT))
    .max(MAX_SHOPPING_ITEMS)
    .readonly()
    .optional(),
  freezeRequest: freezeRequestSchema.optional(),
  npsFeedback: npsFeedbackSchema.optional(),
  coachScanReview: coachScanReviewSchema.optional(),
});
export type ExtendedProfileMeta = Readonly<z.infer<typeof extendedProfileSchema>>;

export function hasSurveyConsent(answers: Answers): boolean {
  return questions.some((key) => Object.hasOwn(answers, key));
}

/** الملف كما خُزّن بكل مفاتيحه، أو undefined لملف لا يُقرأ. */
export function openProfile(orderId: string, profile: unknown): unknown {
  if (typeof profile !== "string") return undefined;
  try {
    return reveal(profile, `profile:${orderId}`);
  } catch {
    // المعرّف وحده: لا نص الخطأ ولا أي جزء من الملف. قد يعني مفتاحًا ناقصًا على الخادم.
    logger.error("online.profile_unreadable", { orderId });
    return undefined;
  }
}

// z.object strips unknown keys. Survey answers must never leak into the metadata DTO.
function parseMeta(raw: unknown): ExtendedProfileMeta {
  const parsed = extendedProfileSchema.safeParse(raw);
  return parsed.success ? parsed.data : {};
}

function parseAnswers(raw: unknown): Answers {
  if (typeof raw !== "object" || raw === null) return {};
  const filtered: Record<string, unknown> = {};
  for (const key of questions) {
    if (Object.hasOwn(raw, key)) filtered[key] = (raw as Record<string, unknown>)[key];
  }
  const parsed = answersSchema.safeParse(filtered);
  return parsed.success ? parsed.data : {};
}

/**
 * هل يقرأ `parseMeta` هذا الملف كما هو؟ يُسأل قبل كل كتابة من خارج البوابة: ملف يرفضه المخطط يُقرأ بعدها
 * فارغًا، فتضيع قراءات المشترك كلها بسبب حقل واحد.
 */
export function isStorableProfileMeta(meta: unknown): boolean {
  return extendedProfileSchema.safeParse(meta).success;
}

export function readExtendedProfile(orderId: string, profile: unknown): ExtendedProfileMeta {
  return parseMeta(openProfile(orderId, profile));
}

export function readAnswers(orderId: string, profile: unknown): Answers {
  return parseAnswers(openProfile(orderId, profile));
}

export function readMemberProfile(orderId: string, profile: unknown) {
  const raw = openProfile(orderId, profile);
  return { meta: parseMeta(raw), answers: parseAnswers(raw) };
}

// Keep unknown keys and survey answers intact. Never replace an unreadable profile with defaults.
export function mergeProfileMeta(
  orderId: string,
  profile: unknown,
  updater: (existing: ExtendedProfileMeta) => ExtendedProfileMeta,
) {
  const raw = profile === null ? {} : openProfile(orderId, profile);
  const parsed = extendedProfileSchema.safeParse(raw);
  if (!parsed.success || typeof raw !== "object" || raw === null) return null;
  const updated = extendedProfileSchema.safeParse(updater(parsed.data));
  return updated.success ? { ...raw, ...updated.data } : null;
}
