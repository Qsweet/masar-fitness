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

const extendedProfileSchema = z
  .object({
    gender: z.enum(["male", "female"]).optional(),
    ageBracket: z.enum(["18_30", "31_45", "46_plus"]).optional(),
    dailyActivity: z.enum(["desk", "moderate", "active"]).optional(),
    femaleStage: z.enum(["standard", "pregnant", "postpartum_nursing"]).optional(),
  })
  .loose();

export interface ExtendedProfileMeta {
  readonly gender?: "male" | "female" | undefined;
  readonly ageBracket?: "18_30" | "31_45" | "46_plus" | undefined;
  readonly dailyActivity?: "desk" | "moderate" | "active" | undefined;
  readonly femaleStage?: "standard" | "pregnant" | "postpartum_nursing" | undefined;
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
  return rows.reverse().map(({ recordedOn, sealedValue }) => ({
    day: recordedOn,
    kg: z
      .number()
      .min(MEASURE_RANGE.minKg)
      .max(MEASURE_RANGE.maxKg)
      .parse(reveal(sealedValue, `weight:${orderId}:${recordedOn}`)),
  }));
}
