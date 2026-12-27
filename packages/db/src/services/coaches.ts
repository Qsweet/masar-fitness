/**
 * الملف العام للمدرب (القرار 173): الاسم والفئة والتفعيل وربط اختياري بمعرّف مستخدم نظام علاقات
 * العملاء. لا راتب ولا جوال ولا هوية: لا عمود لها هنا أصلًا. الكتابة من اللوحة (دفعة لاحقة) ومن مزامنة المدربين.
 */
import {
  DomainError,
  err,
  isServiceCategory,
  ok,
  singleLine,
  type CoachProfile,
  type Result,
  type ServiceCategory,
} from "@masar/domain";
import type { Db } from "../client";
import { writeAudit, type StaffAuditActor } from "../commerce/audit";
import { abort, inTransaction, type Tx } from "../commerce/transaction";
import { clearUpcomingAuto } from "./auto-slot-rows";
import { mapServiceDbError } from "./sql-errors";

const NAME_MIN = 2;
const NAME_MAX = 80;

export interface SaveCoachInput {
  readonly clubId: string;
  /** فارغ = مدرب جديد. */
  readonly coachId?: string;
  /** غيابه يترك الربط كما هو (اللوحة لا تعرضه ولا تغيّره). */
  readonly crmUserId?: number | null;
  readonly name: { readonly ar: string; readonly en: string };
  readonly category: ServiceCategory;
  readonly active: boolean;
  /** صورة ونبذة وشهادات (القرار 179)؛ غيابه يتركها كما هي (مزامنة المدربين). */
  readonly profile?: CoachProfile;
  /** `updated_at` كما رُسم في النموذج: تعديل متزامن يُرفض. */
  readonly expectedUpdatedAt?: Date;
  readonly actor: StaffAuditActor;
  readonly now: Date;
}

function cleanName(raw: string): string | null {
  const name = singleLine(raw);
  return name.length >= NAME_MIN && name.length <= NAME_MAX ? name : null;
}

function checkCoach(
  input: SaveCoachInput,
): Result<{ nameAr: string; nameEn: string }, DomainError> {
  const nameAr = cleanName(input.name.ar);
  const nameEn = cleanName(input.name.en);
  if (nameAr === null || nameEn === null) {
    return err(new DomainError("validation", "coach.name_invalid", { field: "name" }));
  }
  const crm = input.crmUserId ?? null;
  if (crm !== null && (!Number.isInteger(crm) || crm <= 0)) {
    return err(new DomainError("validation", "coach.crm_user_invalid", { field: "crmUserId" }));
  }
  if (!isServiceCategory(input.category)) {
    return err(new DomainError("validation", "coach.category_invalid", { field: "category" }));
  }
  return ok({ nameAr, nameEn });
}

/** قفل صف المدرب داخل ناديه: نقطة التسلسل لتوفره ومواعيده (المحفّز يأخذ القفل نفسه). */
export async function lockCoach(tx: Tx, coachId: string, clubId: string) {
  const rows = await tx.$queryRaw<
    { id: string; category: string; active: boolean; updated_at: Date }[]
  >`
    SELECT id::text AS id, category, active, updated_at FROM service_coaches
    WHERE id = ${coachId}::uuid AND club_id = ${clubId}::uuid FOR UPDATE`;
  return rows[0];
}

export type LockedCoach = NonNullable<Awaited<ReturnType<typeof lockCoach>>>;

/** المدرب مقفولًا بعد فحص وقت تعديله كما رُسم في النموذج. مشترك بين الملف والساعات. */
export async function lockEditableCoach(
  tx: Tx,
  input: {
    readonly coachId: string;
    readonly clubId: string;
    readonly expectedUpdatedAt?: Date | undefined;
  },
): Promise<Result<LockedCoach, DomainError>> {
  const coach = await lockCoach(tx, input.coachId, input.clubId);
  if (coach === undefined) {
    return err(new DomainError("not_found", "coach.not_found"));
  }
  const expected = input.expectedUpdatedAt;
  return expected === undefined || expected.getTime() === coach.updated_at.getTime()
    ? ok(coach)
    : err(new DomainError("conflict", "coach.stale_edit"));
}

export interface HoldingSlot {
  readonly id: string;
  readonly startsAt: Date;
  /** صفر لموعد أضافه موظف ولم يُحجز. */
  readonly bookedCount: number;
}

/**
 * مواعيد لم تنتهِ تمنع تغيير خدمة المدرب وإيقافه: المحجوز، وما أضافه موظف. التلقائي الخالي لا يمنع: يُزال مع الحفظ.
 */
export async function listHoldingSlots(
  db: Db | Tx,
  { clubId, coachId, now }: Pick<SaveCoachInput, "clubId" | "now"> & { readonly coachId: string },
): Promise<readonly HoldingSlot[]> {
  return db.serviceSlot.findMany({
    where: {
      clubId,
      coachId,
      status: "open",
      endsAt: { gt: now },
      NOT: { auto: true, bookedCount: 0 },
    },
    orderBy: [{ startsAt: "asc" }, { id: "asc" }],
    select: { id: true, startsAt: true, bookedCount: true },
  });
}

/** صورة من مكتبة النادي نفسه؛ معرّف من نادٍ آخر يُرفض. */
async function isPhotoKnown(tx: Tx, input: SaveCoachInput): Promise<boolean> {
  const id = input.profile?.photoAssetId ?? null;
  return id === null || (await tx.mediaAsset.count({ where: { id, clubId: input.clubId } })) === 1;
}

function profileData(profile: CoachProfile | undefined) {
  return profile === undefined
    ? {}
    : {
        photoAssetId: profile.photoAssetId,
        bioAr: profile.bio.ar,
        bioEn: profile.bio.en,
        certificates: [...profile.certificates],
      };
}

/**
 * المدرب القائم مقفولًا، أو سبب رفض تعديله. مواعيده التلقائية التي لا حجز عليها لا تمنع إيقافه ولا تغيير خدمته:
 * تُزال هنا، وتُنشأ من جديد بخدمته الجديدة بعد الحفظ. ما انتهى أو أُلغي يبقى بخدمته التي حُجز بها (القرار 189).
 */
async function checkExisting(
  tx: Tx,
  coachId: string,
  input: SaveCoachInput,
): Promise<Result<true, DomainError>> {
  const editable = await lockEditableCoach(tx, { ...input, coachId });
  if (!editable.ok) {
    return editable;
  }
  const moved = editable.value.category !== input.category;
  if (!moved && input.active) {
    return ok(true);
  }
  await clearUpcomingAuto(tx, coachId, input.now);
  // موعد قائم بخدمة لم يعد مدربه يقدمها، أو بمدرب موقوف: يُلغى أو يُبدَّل مدربه أولًا
  if ((await listHoldingSlots(tx, { ...input, coachId })).length > 0) {
    abort(new DomainError("conflict", moved ? "coach.category_in_use" : "coach.has_open_slots"));
  }
  return ok(true);
}

async function writeCoachAudit(tx: Tx, coachId: string, input: SaveCoachInput): Promise<void> {
  const { profile, crmUserId } = input;
  await writeAudit(tx, {
    clubId: input.clubId,
    entityType: "club",
    entityId: input.clubId,
    action: "service_coach_saved",
    fromState: null,
    toState: input.active ? "active" : "inactive",
    actor: input.actor,
    data: {
      coachId,
      category: input.category,
      ...(crmUserId === undefined ? {} : { crmLinked: crmUserId !== null }),
      ...(profile === undefined
        ? {}
        : { photo: profile.photoAssetId !== null, certificates: profile.certificates.length }),
    },
    at: input.now,
  });
}

async function saveInTransaction(
  tx: Tx,
  input: SaveCoachInput,
  names: { nameAr: string; nameEn: string },
): Promise<Result<{ coachId: string }, DomainError>> {
  if (!(await isPhotoKnown(tx, input))) {
    return err(new DomainError("validation", "coach.photo_unknown", { field: "photo" }));
  }
  const data = {
    ...names,
    ...profileData(input.profile),
    ...(input.crmUserId === undefined ? {} : { crmUserId: input.crmUserId }),
    category: input.category,
    active: input.active,
    updatedAt: input.now,
  };
  let coachId = input.coachId;
  if (coachId === undefined) {
    const created = await tx.serviceCoach.create({
      data: { ...data, clubId: input.clubId, createdAt: input.now },
      select: { id: true },
    });
    coachId = created.id;
  } else {
    const editable = await checkExisting(tx, coachId, input);
    if (!editable.ok) {
      return editable;
    }
    await tx.serviceCoach.update({ where: { id: coachId }, data });
  }
  await writeCoachAudit(tx, coachId, input);
  return ok({ coachId });
}

/** ينشئ ملف مدرب أو يعدّله. معرّف نظام علاقات العملاء لا يتكرر في النادي. */
export async function saveServiceCoach(
  db: Db | Tx,
  input: SaveCoachInput,
): Promise<Result<{ coachId: string }, DomainError>> {
  const names = checkCoach(input);
  if (!names.ok) {
    return names;
  }
  try {
    return await inTransaction(db, (tx) => saveInTransaction(tx, input, names.value));
  } catch (error) {
    const mapped = mapServiceDbError(error);
    if (mapped !== undefined) {
      return err(mapped);
    }
    throw error;
  }
}
