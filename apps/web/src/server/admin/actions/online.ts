"use server";

import { changeDigitalOffer, staffActor } from "@masar/db";
import {
  hasPermission,
  nutritionTargetSpan,
  parseDigitalTierPrice,
  type NumericRange,
} from "@masar/domain";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { ADMIN_ROUTES } from "@/config/admin";
import { programSchema, type Program } from "@/features/online/model";
import { getDb } from "@/server/db";
import { requireStaff } from "../guard";

const ACCESS_MIN_DAYS = 7;
const ACCESS_MAX_DAYS = 365;
const CONTENT_JSON_MAX_BYTES = 100_000;
const PRICE_TEXT_MAX = 20;

/** حقل فارغ يعني «لا تجاوز»، لا صفرًا. */
function overrideField({ min, max }: NumericRange) {
  return z
    .string()
    .transform((value) => (value.trim() === "" ? undefined : Number(value)))
    .pipe(z.number().int().min(min).max(max).optional());
}

/** التجاوز لا يخرج عن أقل وأعلى ما تعطيه المعادلة، حتى يقرر أخصائي (القرار 145). */
const OVERRIDE_RANGE = nutritionTargetSpan();

const offerUpdateSchema = z.object({
  versionId: z.uuid(),
  accessDays: z.coerce.number().int().min(ACCESS_MIN_DAYS).max(ACCESS_MAX_DAYS),
  waterCups: overrideField(OVERRIDE_RANGE.waterCups),
  proteinGrams: overrideField(OVERRIDE_RANGE.proteinGrams),
  contentJson: z.string().min(2).max(CONTENT_JSON_MAX_BYTES),
  /** فارغ = السعر كما هو (نموذج نسخة سابقة، أو نموذج رُسم قبل النشر). */
  price: z.string().max(PRICE_TEXT_MAX),
  shareContent: z.boolean(),
});

/** السعر بالهللة، أو undefined لحقل فارغ. نص لا يُقرأ سعرًا يعيد إلى الشاشة برسالته. */
function priceField(text: string): number | undefined {
  if (text.trim() === "") {
    return undefined;
  }
  const parsed = parseDigitalTierPrice(text);
  if (!parsed.ok) {
    redirect(`${ADMIN_ROUTES.onlinePrograms}?error=price_invalid`);
  }
  return parsed.value;
}

function readStr(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

type TargetOverride = NonNullable<Program["targetOverride"]>;

/** التجاوز من حقلي النموذج وحدهما. `goals` القديمة لا تُكتب من جديد. */
function parseProgramPayload(raw: string, targetOverride: TargetOverride): Program {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    redirect(`${ADMIN_ROUTES.onlinePrograms}?error=invalid_json`);
  }
  const programParsed = programSchema.safeParse(json);
  if (!programParsed.success) {
    redirect(`${ADMIN_ROUTES.onlinePrograms}?error=invalid_program`);
  }
  const hasOverride = Object.values(targetOverride).some((value) => value !== undefined);
  return {
    ...programParsed.data,
    goals: undefined,
    targetOverride: hasOverride ? targetOverride : undefined,
  };
}

function overrideAudit(before: unknown, after: TargetOverride) {
  const stored = programSchema.safeParse(before);
  const previous = stored.success ? stored.data.targetOverride : undefined;
  const legacy = stored.success ? stored.data.goals : undefined;
  return {
    waterOverrideBefore: previous?.waterCups ?? null,
    waterOverrideAfter: after.waterCups ?? null,
    proteinOverrideBefore: previous?.proteinGrams ?? null,
    proteinOverrideAfter: after.proteinGrams ?? null,
    // هذا الحفظ يزيل `goals` القديمة من المحتوى، فقيمتها تبقى هنا
    ...(legacy
      ? { legacyWaterCups: legacy.waterCups, legacyProteinGrams: legacy.proteinGrams }
      : {}),
  };
}

/** رمز الخطأ في رابط العودة: أسباب معروفة فقط، وما عداها رسالة عامة. */
const OFFER_ERROR_CODES: ReadonlyMap<string, string> = new Map([
  ["catalog.product_not_found", "not_found"],
  ["catalog.stale_edit", "not_current"],
  ["catalog.version_overlap", "not_current"],
  ["catalog.publish_required", "publish_required"],
  ["catalog.access_days_invalid", "days_invalid"],
]);

function offerErrorCode(reason: string | undefined): string {
  return (reason === undefined ? undefined : OFFER_ERROR_CODES.get(reason)) ?? "invalid";
}

/**
 * تغيير مدة الوصول يفتح نسخة جديدة من المنتج (EA-049)؛ ما سواها يُحفظ في مكانه.
 * تحديث محتوى برنامج يلا ستارت (الجلسات، الوجبات، البيوميكانيك، والتجاوز الصريح لهدفي الماء والبروتين) مع التحقق الصارم بـ Zod 4.
 */
export async function updateDigitalOfferContentAction(formData: FormData): Promise<void> {
  const { staff } = await requireStaff("catalog.write");
  const parsed = offerUpdateSchema.safeParse({
    versionId: readStr(formData, "versionId"),
    accessDays: readStr(formData, "accessDays"),
    waterCups: readStr(formData, "waterCups"),
    proteinGrams: readStr(formData, "proteinGrams"),
    contentJson: readStr(formData, "contentJson"),
    price: readStr(formData, "price"),
    shareContent: readStr(formData, "shareContent") === "1",
  });
  if (!parsed.success) {
    redirect(`${ADMIN_ROUTES.onlinePrograms}?error=invalid`);
  }
  const { waterCups, proteinGrams } = parsed.data;
  const targetOverride: TargetOverride = { waterCups, proteinGrams };
  const changed = await changeDigitalOffer(getDb(), {
    versionId: parsed.data.versionId,
    clubId: staff.clubId,
    accessDays: parsed.data.accessDays,
    priceMinor: priceField(parsed.data.price),
    shareContent: parsed.data.shareContent,
    content: parseProgramPayload(parsed.data.contentJson, targetOverride),
    auditData: (previous) => overrideAudit(previous, targetOverride),
    canChangePublished: hasPermission(staff.role, "catalog.publish"),
    staffId: staff.id,
    actor: staffActor(staff.id),
    now: new Date(),
  });
  if (!changed.ok) {
    redirect(`${ADMIN_ROUTES.onlinePrograms}?error=${offerErrorCode(changed.error.reason)}`);
  }
  revalidatePath(ADMIN_ROUTES.onlinePrograms);
  revalidatePath("/online/today");
  revalidatePath("/online/workout");
  revalidatePath("/online/plan");
  redirect(
    `${ADMIN_ROUTES.onlinePrograms}?saved=${changed.value.written === "version" ? "version" : "1"}`,
  );
}
