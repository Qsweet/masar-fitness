import "server-only";
import { z } from "zod";
import { MEASURE_RANGE, programSchema, questions, type Answers } from "@/features/online/model";
import { cookies } from "next/headers";
import { parseOnlineGender } from "@masar/domain";
import { ONLINE_GENDER_COOKIE } from "./gender";
import { getDb } from "../db";
import { requireEnrollment } from "./auth";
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

const extendedProfileSchema = z
  .object({
    gender: z.enum(["male", "female"]).optional(),
    ageBracket: z.enum(["18_30", "31_45", "46_plus"]).optional(),
    dailyActivity: z.enum(["desk", "moderate", "active"]).optional(),
    femaleStage: z.enum(["standard", "pregnant", "postpartum_nursing"]).optional(),
    goalId: z.enum(["fat_loss", "muscle", "strength", "recovery"]).optional(),
    initialWeightKg: z.number().min(MIN_PROFILE_WEIGHT).max(MAX_PROFILE_WEIGHT).optional(),
    daysPerWeek: z.number().int().min(MIN_PROFILE_DAYS).max(MAX_PROFILE_DAYS).optional(),
    bodyScanBaseline: savedBodyScanSchema.optional(),
    bodyScanLatest: savedBodyScanSchema.optional(),
    lastFormScan: savedFormScanSchema.optional(),
    lastRppgScan: savedRppgScanSchema.optional(),
    shoppingChecked: z.array(z.string().min(1).max(MAX_SCAN_TEXT)).max(MAX_SHOPPING_ITEMS).optional(),
    freezeRequest: freezeRequestSchema.optional(),
    npsFeedback: npsFeedbackSchema.optional(),
    coachScanReview: coachScanReviewSchema.optional(),
  })
  .loose();

export interface ExtendedProfileMeta {
  readonly gender?: "male" | "female" | undefined;
  readonly ageBracket?: "18_30" | "31_45" | "46_plus" | undefined;
  readonly dailyActivity?: "desk" | "moderate" | "active" | undefined;
  readonly femaleStage?: "standard" | "pregnant" | "postpartum_nursing" | undefined;
  readonly goalId?: "fat_loss" | "muscle" | "strength" | "recovery" | undefined;
  readonly initialWeightKg?: number | undefined;
  readonly daysPerWeek?: number | undefined;
  readonly bodyScanBaseline?: SavedBodyScan | undefined;
  readonly bodyScanLatest?: SavedBodyScan | undefined;
  readonly lastFormScan?: SavedFormScan | undefined;
  readonly lastRppgScan?: SavedRppgScan | undefined;
  readonly shoppingChecked?: readonly string[] | undefined;
  readonly freezeRequest?: FreezeRequestMeta | undefined;
  readonly npsFeedback?: NpsFeedbackMeta | undefined;
  readonly coachScanReview?: CoachScanReview | undefined;
}

export async function readEnrollmentInvoice(orderId: string) {
  return getDb().digitalDelivery.findUnique({
    where: { orderId_target: { orderId, target: "daftra" } },
    select: { externalRef: true, state: true },
  });
}

export function hasSurveyConsent(answers: Answers): boolean {
  return questions.some((key) => Object.hasOwn(answers, key));
}

export function readExtendedProfile(orderId: string, profile: unknown): ExtendedProfileMeta {
  if (typeof profile !== "string") return {};
  try {
    const parsed = extendedProfileSchema.safeParse(reveal(profile, `profile:${orderId}`));
    return parsed.success
      ? {
          gender: parsed.data.gender,
          ageBracket: parsed.data.ageBracket,
          dailyActivity: parsed.data.dailyActivity,
          femaleStage: parsed.data.femaleStage,
          goalId: parsed.data.goalId,
          initialWeightKg: parsed.data.initialWeightKg,
          daysPerWeek: parsed.data.daysPerWeek,
          bodyScanBaseline: parsed.data.bodyScanBaseline,
          bodyScanLatest: parsed.data.bodyScanLatest,
          lastFormScan: parsed.data.lastFormScan,
          lastRppgScan: parsed.data.lastRppgScan,
          shoppingChecked: parsed.data.shoppingChecked,
          freezeRequest: parsed.data.freezeRequest,
          npsFeedback: parsed.data.npsFeedback,
          coachScanReview: parsed.data.coachScanReview,
        }
      : {};
  } catch {
    return {};
  }
}

export function readAnswers(orderId: string, profile: unknown): Answers {
  if (typeof profile !== "string") return {};
  try {
    const raw = reveal(profile, `profile:${orderId}`);
    if (typeof raw !== "object" || raw === null) return {};
    const filtered: Record<string, unknown> = {};
    for (const key of questions) {
      if (Object.hasOwn(raw, key)) {
        filtered[key] = (raw as Record<string, unknown>)[key];
      }
    }
    const parsed = answersSchema.safeParse(filtered);
    return parsed.success ? parsed.data : {};
  } catch {
    return {};
  }
}

export async function readPortal() {
  const enrollment = await requireEnrollment();
  const program = programSchema.parse(enrollment.offer.content);
  const db = getDb();
  const [activity, jar] = await Promise.all([
    db.digitalActivity.findMany({ where: { orderId: enrollment.orderId } }),
    cookies(),
  ]);
  const active = program.sessions.find(
    (session) =>
      !activity.some((row) => row.activityKey === session.key && row.completedAt !== null),
  );
  const storedMeta = readExtendedProfile(enrollment.orderId, enrollment.profile);
  const cookieGender = jar.get(ONLINE_GENDER_COOKIE)?.value;
  const meta: ExtendedProfileMeta = {
    ...storedMeta,
    gender: storedMeta.gender ?? parseOnlineGender(cookieGender),
  };
  return {
    enrollment,
    program,
    activity,
    active,
    answers: readAnswers(enrollment.orderId, enrollment.profile),
    meta,
  };
}

export async function readMeasurements(orderId: string) {
  const rows = await getDb().digitalMeasure.findMany({
    where: { orderId },
    orderBy: { recordedOn: "desc" },
    take: 12,
  });
  const parsed: { day: string; kg: number }[] = [];
  for (const { recordedOn, sealedValue } of rows.reverse()) {
    try {
      const value = z
        .number()
        .min(MEASURE_RANGE.minKg)
        .max(MEASURE_RANGE.maxKg)
        .safeParse(reveal(sealedValue, `weight:${orderId}:${recordedOn}`));
      if (value.success) parsed.push({ day: recordedOn, kg: value.data });
    } catch {
      // تجاهل أي سجل تالف دون تعطيل لوحة التقدّم
    }
  }
  return parsed;
}
