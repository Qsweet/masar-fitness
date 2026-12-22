"use server";

import { revalidatePath } from "next/cache";
import { patchEnrollmentMeta } from "./profile-writer";
import {
  savedBodyScanSchema,
  savedFormScanSchema,
  type SavedBodyScan,
  type SavedFormScan,
} from "./profile-reader";

export async function saveBodyScanAction(input: SavedBodyScan): Promise<{ saved: boolean }> {
  const parsed = savedBodyScanSchema.safeParse(input);
  if (!parsed.success) return { saved: false };

  const saved = await patchEnrollmentMeta((existing) => ({
    ...existing,
    bodyScanBaseline: existing.bodyScanBaseline ?? parsed.data,
    bodyScanLatest: parsed.data,
  }));
  if (!saved) return { saved: false };
  revalidatePath("/online/week");
  revalidatePath("/online/scan");
  return { saved: true };
}

export async function saveFormScanAction(input: SavedFormScan): Promise<{ saved: boolean }> {
  const parsed = savedFormScanSchema.safeParse(input);
  if (!parsed.success) return { saved: false };

  const saved = await patchEnrollmentMeta((existing) => ({
    ...existing,
    lastFormScan: parsed.data,
  }));
  if (!saved) return { saved: false };
  revalidatePath("/online/week");
  return { saved: true };
}
