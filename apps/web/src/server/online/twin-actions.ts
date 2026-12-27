"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { MAX_SETS } from "@/features/online/workout-limits";
import { getDb } from "../db";
import {
  parseBoundedNumber,
  parseSet,
  SET_REFUSED,
  type InstantSetInput,
  type InstantSetResult,
} from "./set-input";
import { readTrainingPortal, requireTrainingPortal } from "./training-guard";
import { riyadhDay } from "./twin";
import { protect } from "./vault";

const MIN_SLEEP = 3;
const MAX_SLEEP = 12;
const MIN_SCALE = 1;
const MAX_SCALE = 5;
const MAX_REPS = 500;
const MAX_WEIGHT_TENTHS = 10_000;
const TENTHS_PER_KG = 10;
const MAX_RPE = 10;

/**
 * يحفظ التقييم الصباحي للجاهزية والنوم مشفّرًا بـ AES-256-GCM. مدخل لتوصية التمرين، فتحكمه بوابة السلامة.
 */
export async function recordReadinessAction(form: FormData): Promise<void> {
  const { enrollment } = await requireTrainingPortal();
  const sleepHours = parseBoundedNumber(form.get("sleepHours"), MIN_SLEEP, MAX_SLEEP);
  const soreness = parseBoundedNumber(form.get("soreness"), MIN_SCALE, MAX_SCALE);
  const energy = parseBoundedNumber(form.get("energy"), MIN_SCALE, MAX_SCALE);

  if (sleepHours === null || soreness === null || energy === null) {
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
  revalidatePath("/online/today");
  redirect("/online/today?notice=saved");
}

/** حفظ فوري لجولة التمرين بدون إعادة تحميل أو قفزة للصفحة (لتجربة صالة رياضية بيد واحدة). */
export async function logWorkoutSetInstantAction(
  input: InstantSetInput,
): Promise<InstantSetResult> {
  const portal = await readTrainingPortal();
  if (!portal?.active) return SET_REFUSED;
  const { enrollment, active } = portal;
  if (input.activityKey !== active.key) return SET_REFUSED;
  const set = parseSet(input);
  if (set === null) return SET_REFUSED;
  const { blockIndex, setNumber, ...values } = set;
  const orderId = enrollment.programOrderId;
  const key = { orderId, activityKey: active.key, blockIndex, setNumber };
  await getDb().digitalWorkoutSet.upsert({
    where: { orderId_activityKey_blockIndex_setNumber: key },
    create: { ...key, ...values },
    update: { ...values, completedAt: new Date() },
  });
  revalidatePath("/online/workout");
  revalidatePath("/online/today");
  return { ok: true, set };
}

/**
 * يسجّل جولة تمرين فعلية (التكرارات والوزن بأعشار الكيلو ومستوى الجهد RPE) بعد فحص بوابة السلامة.
 */
export async function logWorkoutSetAction(form: FormData): Promise<void> {
  const { enrollment, active } = await requireTrainingPortal();
  if (!active) redirect("/online/today");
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
        orderId: enrollment.programOrderId,
        activityKey: active.key,
        blockIndex: Math.round(blockIndex),
        setNumber: Math.round(setNumber),
      },
    },
    create: {
      orderId: enrollment.programOrderId,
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
