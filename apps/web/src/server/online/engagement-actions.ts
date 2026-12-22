"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "../db";
import { requireEnrollment } from "./auth";
import { riyadhDay } from "./twin";
import { sealText, supportCasePurpose } from "./vault";

const MAX_WATER_CUPS = 30;
const MAX_PROTEIN_GRAMS = 400;
const MIN_QUESTION_LEN = 4;
const MAX_QUESTION_LEN = 500;
const MAX_OPEN_CASES = 5;

function parseDelta(raw: FormDataEntryValue | null, min: number, max: number): number {
  if (typeof raw !== "string") return 0;
  const value = Number(raw);
  return Number.isInteger(value) && value >= min && value <= max ? value : 0;
}

async function applyHydrationDelta(
  orderId: string,
  waterDelta: number,
  proteinDelta: number,
): Promise<{ readonly waterCups: number; readonly proteinGrams: number }> {
  const today = riyadhDay();
  const initialWater = Math.max(0, Math.min(MAX_WATER_CUPS, waterDelta));
  const initialProtein = Math.max(0, Math.min(MAX_PROTEIN_GRAMS, proteinDelta));

  const [row] = await getDb().$queryRaw<{ waterCups: number; proteinGrams: number }[]>`
    INSERT INTO digital_hydration (order_id, recorded_on, water_cups, protein_grams, updated_at)
    VALUES (${orderId}::uuid, ${today}, ${initialWater}, ${initialProtein}, NOW())
    ON CONFLICT (order_id, recorded_on) DO UPDATE SET
      water_cups = LEAST(${MAX_WATER_CUPS}, GREATEST(0, digital_hydration.water_cups + ${waterDelta})),
      protein_grams = LEAST(${MAX_PROTEIN_GRAMS}, GREATEST(0, digital_hydration.protein_grams + ${proteinDelta})),
      updated_at = NOW()
    RETURNING water_cups AS "waterCups", protein_grams AS "proteinGrams"
  `;
  if (!row) throw new Error("Hydration upsert returned no row");
  return row;
}

/**
 * تحديث فوري (Optimistic-ready) لعدّاد الماء والبروتين بدون إعادة تحميل أو قفزة للصفحة.
 */
export async function adjustHydrationAction(
  rawWaterDelta: number,
  rawProteinDelta: number,
): Promise<{ readonly ok: boolean; readonly waterCups: number; readonly proteinGrams: number }> {
  const enrollment = await requireEnrollment();
  const waterDelta = parseDelta(String(rawWaterDelta), -MAX_WATER_CUPS, MAX_WATER_CUPS);
  const proteinDelta = parseDelta(String(rawProteinDelta), -MAX_PROTEIN_GRAMS, MAX_PROTEIN_GRAMS);
  const saved = await applyHydrationDelta(enrollment.orderId, waterDelta, proteinDelta);
  revalidatePath("/online/today");
  revalidatePath("/online/plan");
  return { ok: true, ...saved };
}

/**
 * يحدّث عدّاد الماء أو البروتين اليومي في PostgreSQL بعملية SQL ذرية (`ON CONFLICT DO UPDATE`)
 * لمنع فقدان النقرات المتسارعة (Race Condition).
 */
export async function updateHydrationAction(form: FormData): Promise<void> {
  const enrollment = await requireEnrollment();
  const waterDelta = parseDelta(form.get("waterDelta"), -MAX_WATER_CUPS, MAX_WATER_CUPS);
  const proteinDelta = parseDelta(form.get("proteinDelta"), -MAX_PROTEIN_GRAMS, MAX_PROTEIN_GRAMS);
  const returnTo = form.get("returnTo") === "/online/plan" ? "/online/plan" : "/online/today";
  await applyHydrationDelta(enrollment.orderId, waterDelta, proteinDelta);
  revalidatePath(returnTo);
  redirect(`${returnTo}?notice=saved`);
}

/**
 * يفتح حالة سؤال خاص مشفّرة بـ AES-256-GCM للمشترك مع سقف 5 تذاكر مفتوحة لمنع الإغراق.
 */
export async function submitCoachQuestionAction(form: FormData): Promise<void> {
  const enrollment = await requireEnrollment();
  const raw = form.get("question");
  const question = typeof raw === "string" ? raw.trim() : "";
  if (question.length < MIN_QUESTION_LEN || question.length > MAX_QUESTION_LEN) {
    redirect("/online/plan?notice=unavailable");
  }

  const { orderId } = enrollment;
  const sealedQuestion = sealText(question, supportCasePurpose(orderId));
  const saved = await getDb().$transaction(
    async (tx) => {
      // تسلسل الطلبات لنفس الاشتراك فقط، والعدّ بعد انتظار القفل يرى ما حفظه الطلب السابق.
      await tx.$queryRaw`SELECT order_id FROM digital_enrollments WHERE order_id = ${orderId}::uuid FOR NO KEY UPDATE`;
      const openCount = await tx.digitalSupportCase.count({ where: { orderId, status: "open" } });
      if (openCount >= MAX_OPEN_CASES) return false;
      await tx.digitalSupportCase.create({
        data: { orderId, question: sealedQuestion, status: "open", scope: "private" },
      });
      return true;
    },
    { isolationLevel: "ReadCommitted" },
  );
  redirect(saved ? "/online/plan?notice=saved" : "/online/plan?notice=unavailable");
}
