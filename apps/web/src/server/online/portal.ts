import "server-only";
import { z } from "zod";
import { MEASURE_RANGE, programSchema } from "@/features/online/model";
import { cookies } from "next/headers";
import { parseOnlineGender } from "@masar/domain";
import { ONLINE_GENDER_COOKIE } from "./gender";
import { getDb } from "../db";
import { requireEnrollment, requireMember } from "./auth";
import { reveal } from "./vault";

import { readHealthGate } from "./health-gate";
import { readMemberProfile, type ExtendedProfileMeta } from "./profile-reader";
export * from "./profile-reader";

export async function readEnrollmentInvoice(orderId: string) {
  return getDb().digitalDelivery.findUnique({
    where: { orderId_target: { orderId, target: "daftra" } },
    select: { externalRef: true, state: true },
  });
}

/** بوابة البرنامج: مغلقة أثناء التجميد. */
export async function readPortal() {
  return loadPortal(await requireEnrollment());
}

/** صفحة الحساب: متاحة أثناء التجميد ليستأنف منها المشترك. */
export async function readAccountPortal() {
  return loadPortal(await requireMember());
}

async function loadPortal(enrollment: Awaited<ReturnType<typeof requireMember>>) {
  const program = programSchema.parse(enrollment.offer.content);
  const db = getDb();
  const [activity, jar] = await Promise.all([
    db.digitalActivity.findMany({ where: { orderId: enrollment.programOrderId } }),
    cookies(),
  ]);
  const active = program.sessions.find(
    (session) =>
      !activity.some((row) => row.activityKey === session.key && row.completedAt !== null),
  );
  const { meta: storedMeta, answers } = readMemberProfile(enrollment.orderId, enrollment.profile);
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
    answers,
    meta,
    ...readHealthGate(enrollment),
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
