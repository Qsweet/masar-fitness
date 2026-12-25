"use server";

import { staffActor } from "@masar/db";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { ADMIN_ROUTES } from "@/config/admin";
import { getAdminDictionary } from "@/i18n/admin";
import { getDb } from "@/server/db";
import { isStorableProfileMeta, readAnswers, readExtendedProfile } from "@/server/online/portal";
import { protect, sealText, supportCasePurpose } from "@/server/online/vault";
import { failed, type AdminFormState } from "../form";
import { requireStaff } from "../guard";

const REPLY_MAX_LENGTH = 1500;
const SCAN_NOTE_MAX_LENGTH = 600;
const COACH_NAME_MAX_LENGTH = 80;

const replySchema = z.object({
  caseId: z.uuid(),
  answer: z.string().trim().min(1).max(REPLY_MAX_LENGTH),
  status: z.enum(["answered", "closed"]),
});

const scanReviewSchema = z.object({
  orderId: z.uuid(),
  noteAr: z.string().trim().min(1).max(SCAN_NOTE_MAX_LENGTH),
  coachName: z.string().trim().min(1).max(COACH_NAME_MAX_LENGTH),
});

type ScanReviewOutcome = "saved" | "conflict" | "unstorable";

function fields(formData: FormData, keys: readonly string[]): Record<string, unknown> {
  return Object.fromEntries(keys.map((key) => [key, formData.get(key)]));
}

/** رد المدرب على استفسار مشترك من النادي نفسه: الرد مختوم في الخزنة، والتغيير في سجل التدقيق. */
export async function replySupportCaseAction(
  _previous: AdminFormState,
  formData: FormData,
): Promise<AdminFormState> {
  const { staff } = await requireStaff("catalog.write");
  const parsed = replySchema.safeParse(fields(formData, ["caseId", "answer", "status"]));
  if (!parsed.success) {
    return failed("online.invalid_reply");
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
    return failed("online.case_not_found");
  }
  const now = new Date();
  await db.$transaction([
    db.digitalSupportCase.update({
      where: { id: existing.id },
      data: {
        answer: sealText(parsed.data.answer, supportCasePurpose(existing.orderId)),
        status: parsed.data.status,
        resolvedAt: now,
      },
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
  redirect(`${ADMIN_ROUTES.onlineCases}?done=online_case_replied`);
}

interface ScanReviewWrite {
  readonly clubId: string;
  readonly staffId: string;
  readonly orderId: string;
  readonly profile: unknown;
  readonly profileRevision: number;
  readonly noteAr: string;
  readonly coachName: string;
}

/**
 * يكتب التوجيه في ملف المشترك المشفَّر بشرط رقم المراجعة: `conflict` إن تغيّر الملف أثناء الكتابة.
 * الملف الجديد يُفحص بمخطط القراءة قبل ختمه: ما لا يقرؤه المخطط لا يُكتب (`unstorable`)، وإلا قُرئ الملف
 * بعدها فارغًا وضاعت قراءات المشترك.
 */
async function persistCoachScanReview(args: ScanReviewWrite): Promise<ScanReviewOutcome> {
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
  if (!isStorableProfileMeta(nextMeta)) {
    return "unstorable";
  }
  return getDb().$transaction(async (tx) => {
    const written = await tx.digitalEnrollment.updateMany({
      where: { orderId: args.orderId, profileRevision: args.profileRevision },
      data: {
        profile: protect({ ...nextMeta, ...answers }, `profile:${args.orderId}`),
        profileRevision: { increment: 1 },
      },
    });
    if (written.count === 0) {
      return "conflict";
    }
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
    return "saved";
  });
}

/**
 * توجيه المدرب على قراءات القوام والأداء لمشترك من النادي نفسه. الاسم الظاهر للمشترك ما يُكتب في
 * النموذج، والفارغ يصير الاسم الافتراضي: السلوك المنشور كما هو. إظهار اسم حساب الموظف قرار معلّق
 * عند المالك.
 */
export async function saveCoachScanReviewAction(
  _previous: AdminFormState,
  formData: FormData,
): Promise<AdminFormState> {
  const { staff } = await requireStaff("catalog.write");
  const raw = fields(formData, ["orderId", "noteAr", "coachName"]);
  const typedName = typeof raw.coachName === "string" ? raw.coachName.trim() : "";
  const coachName =
    typedName === "" ? getAdminDictionary().online.scans.coachNameDefault : typedName;
  const parsed = scanReviewSchema.safeParse({ ...raw, coachName });
  if (!parsed.success) {
    const nameRejected = parsed.error.issues.some((issue) => issue.path[0] === "coachName");
    return failed(nameRejected ? "online.invalid_coach_name" : "online.invalid_review");
  }
  const existing = await getDb().digitalEnrollment.findFirst({
    where: {
      orderId: parsed.data.orderId,
      offer: { version: { product: { clubId: staff.clubId } } },
    },
    select: { orderId: true, profile: true, profileRevision: true },
  });
  if (existing === null) {
    return failed("online.enrollment_not_found");
  }
  const saved = await persistCoachScanReview({
    clubId: staff.clubId,
    staffId: staff.id,
    orderId: existing.orderId,
    profile: existing.profile,
    profileRevision: existing.profileRevision,
    noteAr: parsed.data.noteAr,
    coachName: parsed.data.coachName,
  });
  if (saved !== "saved") {
    return failed(saved === "conflict" ? "online.review_conflict" : "online.invalid_review");
  }
  revalidatePath(ADMIN_ROUTES.onlineScans);
  revalidatePath("/online/week");
  revalidatePath("/online/scan");
  redirect(`${ADMIN_ROUTES.onlineScans}?done=online_scan_reviewed`);
}
