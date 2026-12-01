"use server";

import { redirect } from "next/navigation";
import { getDb } from "../db";
import { requireEnrollment } from "./auth";
import { riyadhDay } from "./twin";

const MAX_WATER_CUPS = 30;
const MAX_PROTEIN_GRAMS = 400;
const MIN_QUESTION_LEN = 4;
const MAX_QUESTION_LEN = 500;

function parseDelta(raw: FormDataEntryValue | null, min: number, max: number): number {
  if (typeof raw !== "string") return 0;
  const value = Number(raw);
  return Number.isInteger(value) && value >= min && value <= max ? value : 0;
}

/** يحدّث عدّاد الماء أو البروتين اليومي في PostgreSQL بحدود آمنة. */
export async function updateHydrationAction(form: FormData): Promise<void> {
  const enrollment = await requireEnrollment();
  const today = riyadhDay();
  const waterDelta = parseDelta(form.get("waterDelta"), -MAX_WATER_CUPS, MAX_WATER_CUPS);
  const proteinDelta = parseDelta(form.get("proteinDelta"), -MAX_PROTEIN_GRAMS, MAX_PROTEIN_GRAMS);
  const returnTo = form.get("returnTo") === "/online/plan" ? "/online/plan" : "/online/today";

  const db = getDb();
  const existing = await db.digitalHydration.findUnique({
    where: { orderId_recordedOn: { orderId: enrollment.orderId, recordedOn: today } },
  });
  const waterCups = Math.max(0, Math.min(MAX_WATER_CUPS, (existing?.waterCups ?? 0) + waterDelta));
  const proteinGrams = Math.max(
    0,
    Math.min(MAX_PROTEIN_GRAMS, (existing?.proteinGrams ?? 0) + proteinDelta),
  );

  await db.digitalHydration.upsert({
    where: { orderId_recordedOn: { orderId: enrollment.orderId, recordedOn: today } },
    create: { orderId: enrollment.orderId, recordedOn: today, waterCups, proteinGrams },
    update: { waterCups, proteinGrams },
  });
  redirect(`${returnTo}?notice=saved`);
}

/**
 * AZM-09: يفتح حالة سؤال خاص واحدة بلا تكرار للمشترك عند طرح سؤال خارج المكتبة المعتمدة،
 * ويُبقي نطاقها معزولًا (`scope: 'private'`) حتى مراجعة المدرب أو المختص.
 */
export async function submitCoachQuestionAction(form: FormData): Promise<void> {
  const enrollment = await requireEnrollment();
  const raw = form.get("question");
  const question = typeof raw === "string" ? raw.trim() : "";
  if (question.length < MIN_QUESTION_LEN || question.length > MAX_QUESTION_LEN) {
    redirect("/online/plan?notice=unavailable");
  }

  const db = getDb();
  const duplicate = await db.digitalSupportCase.findFirst({
    where: { orderId: enrollment.orderId, status: "open", question },
    select: { id: true },
  });
  if (duplicate === null) {
    await db.digitalSupportCase.create({
      data: {
        orderId: enrollment.orderId,
        question,
        status: "open",
        scope: "private",
      },
    });
  }
  redirect("/online/plan?notice=saved");
}
