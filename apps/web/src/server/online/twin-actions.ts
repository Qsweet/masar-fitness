"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { MAX_SETS } from "@/features/online/workout-limits";
import { getDb } from "../db";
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

export interface InstantSetInput {
  readonly activityKey: string;
  readonly blockIndex: number;
  readonly setNumber: number;
  readonly reps: number;
  readonly weightKg: number;
  readonly rpe: number;
}

export interface InstantSetResult {
  readonly ok: boolean;
  readonly set: {
    readonly blockIndex: number;
    readonly setNumber: number;
    readonly reps: number;
    readonly weightTenths: number;
    readonly rpe: number;
  } | null;
}

/** حفظ فوري لجولة التمرين بدون إعادة تحميل أو قفزة للصفحة (لتجربة صالة رياضية بيد واحدة). */
export async function logWorkoutSetInstantAction(
  input: InstantSetInput,
): Promise<InstantSetResult> {
  const portal = await readTrainingPortal();
  if (!portal?.active) return { ok: false, set: null };
  const { enrollment, active } = portal;
  if (input.activityKey !== active.key) return { ok: false, set: null };
  const blockIndex = parseBoundedNumber(String(input.blockIndex), 0, MAX_SETS);
  const setNumber = parseBoundedNumber(String(input.setNumber), 1, MAX_SETS);
  const reps = parseBoundedNumber(String(input.reps), 1, MAX_REPS);
  const weightKg = parseBoundedNumber(String(input.weightKg), 0, MAX_WEIGHT_TENTHS / TENTHS_PER_KG);
  const rpe = parseBoundedNumber(String(input.rpe), 1, MAX_RPE);
  if (
    blockIndex === null ||
    setNumber === null ||
    reps === null ||
    weightKg === null ||
    rpe === null
  ) {
    return { ok: false, set: null };
  }
  const bIdx = Math.round(blockIndex);
  const sNum = Math.round(setNumber);
  const rVal = Math.round(reps);
  const wTenths = Math.round(weightKg * TENTHS_PER_KG);
  const rpeVal = Math.round(rpe);
  await getDb().digitalWorkoutSet.upsert({
    where: {
      orderId_activityKey_blockIndex_setNumber: {
        orderId: enrollment.programOrderId,
        activityKey: active.key,
        blockIndex: bIdx,
        setNumber: sNum,
      },
    },
    create: {
      orderId: enrollment.programOrderId,
      activityKey: active.key,
      blockIndex: bIdx,
      setNumber: sNum,
      reps: rVal,
      weightTenths: wTenths,
      rpe: rpeVal,
    },
    update: { reps: rVal, weightTenths: wTenths, rpe: rpeVal, completedAt: new Date() },
  });
  revalidatePath("/online/workout");
  revalidatePath("/online/today");
  return {
    ok: true,
    set: { blockIndex: bIdx, setNumber: sNum, reps: rVal, weightTenths: wTenths, rpe: rpeVal },
  };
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
