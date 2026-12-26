import "server-only";
import {
  computeDigitalTwin,
  type DigitalTwinMetrics,
  type LoggedSetMetric,
  type ReadinessInput,
} from "@masar/domain";
import { z } from "zod";
import { getDb } from "../db";
import { reveal } from "./vault";

const MS_PER_DAY = 86_400_000;
const SEVEN_DAYS = 7;
const MIN_SLEEP = 3;
const MAX_SLEEP = 12;
const MIN_SCALE = 1;
const MAX_SCALE = 5;

const readinessSchema = z.object({
  sleepHours: z.number().min(MIN_SLEEP).max(MAX_SLEEP),
  soreness: z.number().int().min(MIN_SCALE).max(MAX_SCALE),
  energy: z.number().int().min(MIN_SCALE).max(MAX_SCALE),
});

export interface LoggedSetSummary {
  readonly blockIndex: number;
  readonly setNumber: number;
  readonly reps: number;
  readonly weightTenths: number;
  readonly rpe: number;
}

export interface DigitalTwinSnapshot {
  readonly metrics: DigitalTwinMetrics;
  readonly hasTodayCheckIn: boolean;
  readonly todaySetsCount: number;
}

export function riyadhDay(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Riyadh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

function parseReadiness(
  orderId: string,
  recordedOn: string,
  sealedPayload: string,
): ReadinessInput | null {
  try {
    const raw = reveal(sealedPayload, `readiness:${orderId}:${recordedOn}`);
    const parsed = readinessSchema.safeParse(raw);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/**
 * يقرأ التقييم الصباحي المشفر والجولات المسجلة لآخر 7 أيام من PostgreSQL
 * ويحسب مؤشرات التوأم الرقمي والتعافي عبر `@masar/domain`.
 */
export async function readDigitalTwin(
  orderId: string,
  accountOrderIds: readonly string[],
): Promise<DigitalTwinSnapshot> {
  const now = new Date();
  const today = riyadhDay(now);
  const since = new Date(now.getTime() - SEVEN_DAYS * MS_PER_DAY);
  const db = getDb();

  const [latestReadiness, recentSets] = await Promise.all([
    db.digitalReadiness.findFirst({
      where: { orderId },
      orderBy: { recordedOn: "desc" },
    }),
    db.digitalWorkoutSet.findMany({
      where: { orderId: { in: [...accountOrderIds] }, completedAt: { gte: since } },
      orderBy: { completedAt: "desc" },
    }),
  ]);

  const readiness =
    latestReadiness === null
      ? null
      : parseReadiness(orderId, latestReadiness.recordedOn, latestReadiness.sealedPayload);

  const setMetrics: LoggedSetMetric[] = recentSets.map((row) => ({
    reps: row.reps,
    weightTenths: row.weightTenths,
    rpe: row.rpe,
    daysAgo: Math.max(0, Math.floor((now.getTime() - row.completedAt.getTime()) / MS_PER_DAY)),
  }));

  const todaySetsCount = setMetrics.filter((s) => s.daysAgo === 0).length;

  return {
    metrics: computeDigitalTwin(setMetrics, readiness),
    hasTodayCheckIn: latestReadiness?.recordedOn === today,
    todaySetsCount,
  };
}

/** يقرأ الجولات المسجلة لجلسة تمرين محددة لعرضها داخل مشغّل التمرين الحي. */
export async function readSessionSets(
  orderId: string,
  activityKey: string,
): Promise<LoggedSetSummary[]> {
  return getDb().digitalWorkoutSet.findMany({
    where: { orderId, activityKey },
    orderBy: [{ blockIndex: "asc" }, { setNumber: "asc" }],
    select: { blockIndex: true, setNumber: true, reps: true, weightTenths: true, rpe: true },
  });
}
