"use server";

import { redirect } from "next/navigation";
import { trainingNeedsReview } from "@/features/online/model";
import { getDb } from "../db";
import { requireEnrollment } from "./auth";
import { readPortal } from "./portal";
import { riyadhDay } from "./twin";
import { protect } from "./vault";

const MIN_SLEEP = 3;
const MAX_SLEEP = 12;
const MIN_SCALE = 1;
const MAX_SCALE = 5;
const MAX_SETS = 20;
const MAX_REPS = 500;
const MAX_WEIGHT_TENTHS = 10_000;
const TENTHS_PER_KG = 10;
const MAX_RPE = 10;

function parseBoundedNumber(
  raw: FormDataEntryValue | null,
  min: number,
  max: number,
): number | null {
  if (typeof raw !== "string") return null;
  const value = Number(raw);
  return Number.isFinite(value) && value >= min && value <= max ? value : null;
}

/**
 * يحفظ التقييم الصباحي للجاهزية والنوم مشفّرًا بـ AES-256-GCM بعد تحقق الجلسة والموافقة الصريحة.
 */
export async function recordReadinessAction(form: FormData): Promise<void> {
  const enrollment = await requireEnrollment();
  const sleepHours = parseBoundedNumber(form.get("sleepHours"), MIN_SLEEP, MAX_SLEEP);
  const soreness = parseBoundedNumber(form.get("soreness"), MIN_SCALE, MAX_SCALE);
  const energy = parseBoundedNumber(form.get("energy"), MIN_SCALE, MAX_SCALE);

  if (
    sleepHours === null ||
    soreness === null ||
    energy === null ||
    form.get("consent") !== "yes"
  ) {
    redirect("/online/today?notice=unavailable");
  }

  const day = riyadhDay();
  const sealedPayload = protect(
    { sleepHours, soreness: Math.round(soreness), energy: Math.round(energy) },
    `readiness:${enrollment.orderId}:${day}`,
  );
  await getDb().digitalReadiness.upsert({
    where: { orderId_recordedOn: { orderId: enrollment.orderId, recordedOn: day } },
    create: { orderId: enrollment.orderId, recordedOn: day, sealedPayload },
    update: { sealedPayload },
  });
  redirect("/online/today?notice=saved");
}

/**
 * يسجّل جولة تمرين فعلية (التكرارات والوزن بأعشار الكيلو ومستوى الجهد RPE) بعد فحص بوابة السلامة.
 */
export async function logWorkoutSetAction(form: FormData): Promise<void> {
  const { enrollment, active, answers } = await readPortal();
  if (!active || trainingNeedsReview(answers)) {
    redirect("/online/today");
  }
  const key = form.get("activityKey");
  const blockIndex = parseBoundedNumber(form.get("blockIndex"), 0, MAX_SETS);
  const setNumber = parseBoundedNumber(form.get("setNumber"), 1, MAX_SETS);
  const reps = parseBoundedNumber(form.get("reps"), 1, MAX_REPS);
  const weightKg = parseBoundedNumber(form.get("weightKg"), 0, MAX_WEIGHT_TENTHS / TENTHS_PER_KG);
  const rpe = parseBoundedNumber(form.get("rpe"), 1, MAX_RPE);

  if (
    key !== active.key ||
    blockIndex === null ||
    setNumber === null ||
    reps === null ||
    weightKg === null ||
    rpe === null
  ) {
    redirect("/online/workout?notice=unavailable");
  }

  const weightTenths = Math.round(weightKg * TENTHS_PER_KG);
  await getDb().digitalWorkoutSet.upsert({
    where: {
      orderId_activityKey_blockIndex_setNumber: {
        orderId: enrollment.orderId,
        activityKey: active.key,
        blockIndex: Math.round(blockIndex),
        setNumber: Math.round(setNumber),
      },
    },
    create: {
      orderId: enrollment.orderId,
      activityKey: active.key,
      blockIndex: Math.round(blockIndex),
      setNumber: Math.round(setNumber),
      reps: Math.round(reps),
      weightTenths,
      rpe: Math.round(rpe),
    },
    update: {
      reps: Math.round(reps),
      weightTenths,
      rpe: Math.round(rpe),
      completedAt: new Date(),
    },
  });
  redirect("/online/workout?notice=saved");
}
