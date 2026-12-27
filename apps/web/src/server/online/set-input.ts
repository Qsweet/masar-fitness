import "server-only";
import { MAX_SETS } from "@/features/online/workout-limits";

const MAX_REPS = 500;
const MAX_WEIGHT_TENTHS = 10_000;
const TENTHS_PER_KG = 10;
const MAX_RPE = 10;

export function parseBoundedNumber(
  raw: FormDataEntryValue | null,
  min: number,
  max: number,
): number | null {
  if (typeof raw !== "string") return null;
  const value = Number(raw);
  return Number.isFinite(value) && value >= min && value <= max ? value : null;
}

export interface InstantSetInput {
  readonly activityKey: string;
  readonly blockIndex: number;
  readonly setNumber: number;
  readonly reps: number;
  readonly weightKg: number;
  readonly rpe: number;
}

export interface SetValues {
  readonly blockIndex: number;
  readonly setNumber: number;
  readonly reps: number;
  readonly weightTenths: number;
  readonly rpe: number;
}

export interface InstantSetResult {
  readonly ok: boolean;
  readonly set: SetValues | null;
}

/** حفظ جولة من مسجّل التمرين: للمشترك، أو لصاحب التجربة المجانية (القرار 184). */
export type SaveSet = (input: InstantSetInput) => Promise<InstantSetResult>;

export const SET_REFUSED: InstantSetResult = { ok: false, set: null };

/** قيم الجولة ضمن الحدود ومقرَّبة، أو null. الإجراء نقطة عامة، فالأنواع لا تكفي. */
export function parseSet(input: InstantSetInput): SetValues | null {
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
    return null;
  }
  return {
    blockIndex: Math.round(blockIndex),
    setNumber: Math.round(setNumber),
    reps: Math.round(reps),
    weightTenths: Math.round(weightKg * TENTHS_PER_KG),
    rpe: Math.round(rpe),
  };
}
