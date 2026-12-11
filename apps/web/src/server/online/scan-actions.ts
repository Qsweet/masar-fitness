"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "../db";
import { currentEnrollment } from "./auth";
import {
  readAnswers,
  readExtendedProfile,
  savedBodyScanSchema,
  savedFormScanSchema,
  type SavedBodyScan,
  type SavedFormScan,
} from "./portal";
import { protect } from "./vault";

export async function saveBodyScanAction(input: SavedBodyScan): Promise<{ saved: boolean }> {
  const parsed = savedBodyScanSchema.safeParse(input);
  if (!parsed.success) return { saved: false };

  const enrollment = await currentEnrollment();
  if (!enrollment) return { saved: false };

  const answers = readAnswers(enrollment.orderId, enrollment.profile);
  const existing = readExtendedProfile(enrollment.orderId, enrollment.profile);
  const nextMeta = {
    ...existing,
    bodyScanBaseline: existing.bodyScanBaseline ?? parsed.data,
    bodyScanLatest: parsed.data,
  };

  await getDb().digitalEnrollment.update({
    where: { orderId: enrollment.orderId },
    data: {
      profile: protect({ ...nextMeta, ...answers }, `profile:${enrollment.orderId}`),
      profileRevision: { increment: 1 },
    },
  });
  revalidatePath("/online/week");
  revalidatePath("/online/scan");
  return { saved: true };
}

export async function saveFormScanAction(input: SavedFormScan): Promise<{ saved: boolean }> {
  const parsed = savedFormScanSchema.safeParse(input);
  if (!parsed.success) return { saved: false };

  const enrollment = await currentEnrollment();
  if (!enrollment) return { saved: false };

  const answers = readAnswers(enrollment.orderId, enrollment.profile);
  const existing = readExtendedProfile(enrollment.orderId, enrollment.profile);
  const nextMeta = {
    ...existing,
    lastFormScan: parsed.data,
  };

  await getDb().digitalEnrollment.update({
    where: { orderId: enrollment.orderId },
    data: {
      profile: protect({ ...nextMeta, ...answers }, `profile:${enrollment.orderId}`),
      profileRevision: { increment: 1 },
    },
  });
  revalidatePath("/online/week");
  return { saved: true };
}
