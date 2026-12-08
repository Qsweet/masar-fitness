"use server";

import { Prisma } from "@masar/db";
import {
  parseAgeBracket,
  parseDailyActivity,
  parseFemaleStage,
  parseOnlineGender,
} from "@masar/domain";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { online } from "@/i18n/dictionaries/online-ar";
import {
  MEASURE_RANGE,
  completedSurvey,
  timePattern,
  trainingNeedsReview,
} from "@/features/online/model";
import { getDb } from "../db";
import { requireEnrollment } from "./auth";
import { ONLINE_GENDER_COOKIE } from "./gender";
import { readAnswers, readExtendedProfile, readPortal } from "./portal";
import { protect } from "./vault";

function integer(value: FormDataEntryValue | null): number {
  return typeof value === "string" && /^\d{1,9}$/u.test(value) ? Number(value) : -1;
}

export async function applyAnswers(form: FormData): Promise<void> {
  const profile = await requireEnrollment();
  if (!completedSurvey(readAnswers(profile.orderId, profile.profile))) redirect("/online/survey");
  const changed = await getDb().digitalEnrollment.updateMany({
    where: { orderId: profile.orderId, profileRevision: integer(form.get("revision")) },
    data: { surveyCompletedAt: new Date(), profileRevision: { increment: 1 } },
  });
  if (changed.count !== 1) redirect("/online/survey?notice=conflict");
  redirect("/online/plan");
}

export async function activityAction(form: FormData): Promise<void> {
  const { enrollment, active, answers } = await readPortal();
  if (!active) redirect("/online/today");
  if (active.key !== form.get("key") || trainingNeedsReview(answers)) redirect("/online/today");
  const db = getDb();
  if (form.get("mode") === "finish") {
    await db.digitalActivity.updateMany({
      where: { orderId: enrollment.orderId, activityKey: active.key, completedAt: null },
      data: { completedAt: new Date() },
    });
    redirect("/online/today?notice=saved");
  }
  await db.digitalActivity.upsert({
    where: { orderId_activityKey: { orderId: enrollment.orderId, activityKey: active.key } },
    create: { orderId: enrollment.orderId, activityKey: active.key },
    update: {},
  });
  redirect("/online/workout");
}

const ARABIC_INDIC_ZERO = 0x0660;
const EXTENDED_ARABIC_ZERO = 0x06f0;

function normalizeWeightInput(raw: string): string {
  return raw
    .trim()
    .replace(/[٠-٩]/gu, (d) => String(d.charCodeAt(0) - ARABIC_INDIC_ZERO))
    .replace(/[۰-۹]/gu, (d) => String(d.charCodeAt(0) - EXTENDED_ARABIC_ZERO))
    .replace(/[٫،,]/gu, ".");
}

export async function recordWeight(form: FormData): Promise<void> {
  const profile = await requireEnrollment();
  const rawInput = form.get("weight");
  const normalized = typeof rawInput === "string" ? normalizeWeightInput(rawInput) : "";
  const kg = Number(normalized);
  if (
    !/^\d{2,3}(?:\.\d{1,2})?$/u.test(normalized) ||
    kg < MEASURE_RANGE.minKg ||
    kg > MEASURE_RANGE.maxKg ||
    form.get("consent") !== "yes"
  )
    redirect("/online/week?notice=unavailable");
  const day = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Riyadh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const sealedValue = protect(kg, `weight:${profile.orderId}:${day}`);
  await getDb().digitalMeasure.upsert({
    where: { orderId_recordedOn: { orderId: profile.orderId, recordedOn: day } },
    create: { orderId: profile.orderId, recordedOn: day, sealedValue },
    update: { sealedValue },
  });
  redirect("/online/week?notice=saved");
}

export async function updateReminder(form: FormData): Promise<void> {
  const profile = await requireEnrollment();
  const time = form.get("time");
  const reminderTime = form.get("mode") === "off" ? null : time;
  if (
    reminderTime !== null &&
    (typeof reminderTime !== "string" || !timePattern.test(reminderTime))
  ) {
    redirect("/online/account?notice=unavailable");
  }
  await getDb().digitalEnrollment.update({
    where: { orderId: profile.orderId },
    data: { reminderTime },
  });
  redirect("/online/account?notice=saved");
}

const GENDER_COOKIE_SECONDS = 2_592_000;

function fieldStr(form: FormData, key: string): string {
  const val = form.get(key);
  return typeof val === "string" ? val : "";
}

export async function updatePersonalProfile(form: FormData): Promise<void> {
  const enrollment = await requireEnrollment();
  const answers = readAnswers(enrollment.orderId, enrollment.profile);
  const existing = readExtendedProfile(enrollment.orderId, enrollment.profile);
  const gender = parseOnlineGender(fieldStr(form, "gender"));
  const nextMeta = {
    ...existing,
    gender,
    ageBracket: parseAgeBracket(fieldStr(form, "ageBracket")),
    dailyActivity: parseDailyActivity(fieldStr(form, "dailyActivity")),
    femaleStage: gender === "female" ? parseFemaleStage(fieldStr(form, "femaleStage")) : "standard",
  };
  await getDb().digitalEnrollment.update({
    where: { orderId: enrollment.orderId },
    data: {
      profile: protect({ ...nextMeta, ...answers }, `profile:${enrollment.orderId}`),
      profileRevision: { increment: 1 },
    },
  });
  (await cookies()).set(ONLINE_GENDER_COOKIE, gender, {
    path: "/",
    maxAge: GENDER_COOKIE_SECONDS,
    sameSite: "lax",
  });
  redirect("/online/today?notice=saved");
}

export async function eraseProfile(form: FormData): Promise<void> {
  const profile = await requireEnrollment();
  if (form.get("confirm") !== online.deleteProfile) redirect("/online/account");
  const db = getDb();
  await db.$transaction([
    db.digitalEnrollment.update({
      where: { orderId: profile.orderId },
      data: {
        profile: Prisma.DbNull,
        profileRevision: { increment: 1 },
        surveyCompletedAt: null,
        reminderTime: null,
      },
    }),
    db.digitalMeasure.deleteMany({ where: { orderId: profile.orderId } }),
    db.digitalReadiness.deleteMany({ where: { orderId: profile.orderId } }),
    db.digitalWorkoutSet.deleteMany({ where: { orderId: profile.orderId } }),
    db.digitalHydration.deleteMany({ where: { orderId: profile.orderId } }),
    db.digitalSupportCase.deleteMany({ where: { orderId: profile.orderId } }),
    db.digitalActivity.deleteMany({ where: { orderId: profile.orderId } }),
  ]);
  redirect("/online/account?notice=saved");
}
