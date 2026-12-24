"use server";

import { changeDigitalOffer, staffActor } from "@masar/db";
import { hasPermission, nutritionTargetSpan, type NumericRange } from "@masar/domain";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { ADMIN_ROUTES } from "@/config/admin";
import { programSchema, type Program } from "@/features/online/model";
import { getDb } from "@/server/db";
import { readAnswers, readExtendedProfile } from "@/server/online/portal";
import { protect, sealText, supportCasePurpose } from "@/server/online/vault";
import { requireStaff } from "../guard";

const ACCESS_MIN_DAYS = 7;
const ACCESS_MAX_DAYS = 365;
const REPLY_MAX_LEN = 1500;
const SCAN_NOTE_MAX_LEN = 600;
const COACH_NAME_MAX_LEN = 80;
const CONTENT_JSON_MAX_BYTES = 100_000;

const scanReviewSchema = z.object({
  orderId: z.uuid(),
  noteAr: z.string().trim().min(1).max(SCAN_NOTE_MAX_LEN),
  coachName: z.string().trim().min(1).max(COACH_NAME_MAX_LEN).default("مدرب مسار المعتمد"),
});

const replySchema = z.object({
  caseId: z.uuid(),
  answer: z.string().trim().min(1).max(REPLY_MAX_LEN),
  status: z.enum(["answered", "closed"]),
});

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
});

function readStr(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

/**
 * رد المدرب/المشرف على تذكرة مشترك يلا ستارت مع فحص ملكية النادي وتسجيل التدقيق (AuditLog).
 */
export async function replySupportCaseAction(formData: FormData): Promise<void> {
  const { staff } = await requireStaff("catalog.write");
  const parsed = replySchema.safeParse({
    caseId: readStr(formData, "caseId"),
    answer: readStr(formData, "answer"),
    status: readStr(formData, "status"),
  });
  if (!parsed.success) {
    redirect(`${ADMIN_ROUTES.onlineCases}?error=invalid`);
  }
  const db = getDb();
  const existing = await db.digitalSupportCase.findFirst({
    where: {
      id: parsed.data.caseId,
      enrollment: { offer: { version: { product: { clubId: staff.clubId } } } },
    },
    select: { id: true, orderId: true, status: true },
  });
  if (existing === null) {
    redirect(`${ADMIN_ROUTES.onlineCases}?error=not_found`);
  }
  const now = new Date();
  const sealedAnswer = sealText(parsed.data.answer, supportCasePurpose(existing.orderId));
  await db.$transaction([
    db.digitalSupportCase.update({
      where: { id: existing.id },
      data: { answer: sealedAnswer, status: parsed.data.status, resolvedAt: now },
    }),
    db.auditLog.create({
      data: {
        clubId: staff.clubId,
        entityType: "digital_support_case",
        entityId: existing.id,
        action: "online.case.replied",
        fromState: existing.status,
        toState: parsed.data.status,
        actor: staffActor(staff.id),
        data: { staffId: staff.id },
        createdAt: now,
      },
    }),
  ]);
  revalidatePath(ADMIN_ROUTES.onlineCases);
  revalidatePath("/online/plan");
  redirect(`${ADMIN_ROUTES.onlineCases}?saved=1`);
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

async function persistCoachScanReview(args: {
  readonly clubId: string;
  readonly staffId: string;
  readonly orderId: string;
  readonly profile: unknown;
  readonly profileRevision: number;
  readonly noteAr: string;
  readonly coachName: string;
}): Promise<boolean> {
  const now = new Date();
  const answers = readAnswers(args.orderId, args.profile);
  const meta = readExtendedProfile(args.orderId, args.profile);
  const nextMeta = {
    ...meta,
    coachScanReview: {
      noteAr: args.noteAr,
      reviewedByName: args.coachName,
      reviewedAtIso: now.toISOString(),
    },
  };
  return getDb().$transaction(async (tx) => {
    const res = await tx.digitalEnrollment.updateMany({
      where: { orderId: args.orderId, profileRevision: args.profileRevision },
      data: {
        profile: protect({ ...nextMeta, ...answers }, `profile:${args.orderId}`),
        profileRevision: { increment: 1 },
      },
    });
    if (res.count === 0) return false;
    await tx.auditLog.create({
      data: {
        clubId: args.clubId,
        entityType: "digital_enrollment",
        entityId: args.orderId,
        action: "online.scan.reviewed",
        actor: staffActor(args.staffId),
        data: { staffId: args.staffId, coachName: args.coachName },
        createdAt: now,
      },
    });
    return true;
  });
}

/**
 * حفظ ملاحظة ومراجعة المدرب المعتمد على مسوحات القوام والأداء (33 نقطة) داخل الخزنة المشفرة للمشترك.
 */
export async function saveCoachScanReviewAction(formData: FormData): Promise<void> {
  const { staff } = await requireStaff("catalog.write");
  const rawCoachName = readStr(formData, "coachName").trim();
  const parsed = scanReviewSchema.safeParse({
    orderId: readStr(formData, "orderId"),
    noteAr: readStr(formData, "noteAr"),
    coachName: rawCoachName.length > 0 ? rawCoachName : "مدرب مسار المعتمد",
  });
  if (!parsed.success) redirect(`${ADMIN_ROUTES.onlineScans}?error=invalid`);

  const existing = await getDb().digitalEnrollment.findFirst({
    where: {
      orderId: parsed.data.orderId,
      offer: { version: { product: { clubId: staff.clubId } } },
    },
    select: { orderId: true, profile: true, profileRevision: true },
  });
  if (existing === null) redirect(`${ADMIN_ROUTES.onlineScans}?error=not_found`);

  const updated = await persistCoachScanReview({
    clubId: staff.clubId,
    staffId: staff.id,
    orderId: existing.orderId,
    profile: existing.profile,
    profileRevision: existing.profileRevision,
    noteAr: parsed.data.noteAr,
    coachName: parsed.data.coachName,
  });
  if (!updated) redirect(`${ADMIN_ROUTES.onlineScans}?error=conflict`);

  revalidatePath(ADMIN_ROUTES.onlineScans);
  revalidatePath("/online/week");
  revalidatePath("/online/scan");
  redirect(`${ADMIN_ROUTES.onlineScans}?saved=1`);
}
