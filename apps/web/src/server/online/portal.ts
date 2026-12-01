import "server-only";
import { z } from "zod";
import { MEASURE_RANGE, programSchema, questions, type Answers } from "@/features/online/model";
import { getDb } from "../db";
import { requireEnrollment } from "./auth";
import { reveal } from "./vault";

const answersSchema = z.partialRecord(
  z.enum(questions),
  z.union([z.string(), z.array(z.string())]),
);

export function readAnswers(orderId: string, profile: unknown): Answers {
  if (typeof profile !== "string") return {};
  return answersSchema.parse(reveal(profile, `profile:${orderId}`));
}

export async function readPortal() {
  const enrollment = await requireEnrollment();
  const program = programSchema.parse(enrollment.offer.content);
  const db = getDb();
  const activity = await db.digitalActivity.findMany({ where: { orderId: enrollment.orderId } });
  const active = program.sessions.find(
    (session) =>
      !activity.some((row) => row.activityKey === session.key && row.completedAt !== null),
  );
  return {
    enrollment,
    program,
    activity,
    active,
    answers: readAnswers(enrollment.orderId, enrollment.profile),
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
