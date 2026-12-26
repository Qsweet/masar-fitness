/**
 * الملف العام للمدرب وتوفره (القرار 173): الاسم والفئة والتفعيل وربط اختياري بمعرّف مستخدم نظام علاقات
 * العملاء. لا راتب ولا جوال ولا هوية: لا عمود لها هنا أصلًا. الكتابة من اللوحة (دفعة لاحقة) ومن مزامنة المدربين.
 */
import {
  DomainError,
  checkCoachException,
  checkWeeklyHours,
  err,
  isServiceCategory,
  ok,
  singleLine,
  type CoachAvailability,
  type CoachException,
  type CoachProfile,
  type Result,
  type ServiceCategory,
  type WeeklyWindow,
} from "@masar/domain";
import type { Db } from "../client";
import { writeAudit, type StaffAuditActor } from "../commerce/audit";
import { inTransaction, type Tx } from "../commerce/transaction";
import { mapServiceDbError } from "./sql-errors";

const NAME_MIN = 2;
const NAME_MAX = 80;
const DATE_LENGTH = 10;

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

async function hasUpcomingOpenSlot(tx: Tx, coachId: string, now: Date): Promise<boolean> {
  const slot = await tx.serviceSlot.findFirst({
    where: { coachId, status: "open", endsAt: { gt: now } },
    select: { id: true },
  });
  return slot !== null;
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

/** المدرب القائم مقفولًا، أو سبب رفض تعديله. */
async function checkExisting(
  tx: Tx,
  coachId: string,
  input: SaveCoachInput,
): Promise<Result<true, DomainError>> {
  const coach = await lockCoach(tx, coachId, input.clubId);
  if (coach === undefined) {
    return err(new DomainError("not_found", "coach.not_found"));
  }
  const expected = input.expectedUpdatedAt;
  if (expected !== undefined && expected.getTime() !== coach.updated_at.getTime()) {
    return err(new DomainError("conflict", "coach.stale_edit"));
  }
  // إيقاف مدرب عليه مواعيد قادمة مفتوحة يتركها تُحجز بلا مدرب: تُلغى مواعيده أو يُبدَّل مدربها أولًا
  if (!input.active && (await hasUpcomingOpenSlot(tx, coachId, input.now))) {
    return err(new DomainError("conflict", "coach.has_open_slots"));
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
  db: Db,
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

export interface CoachHoursInput {
  readonly clubId: string;
  readonly coachId: string;
  /** الساعات الأسبوعية كاملة: تحل محل ما قبلها. */
  readonly windows: readonly WeeklyWindow[];
  readonly actor: StaffAuditActor;
  readonly now: Date;
}

/** يستبدل الساعات الأسبوعية كلها تحت قفل المدرب. المواعيد القائمة لا تتغير. */
export async function setCoachWeeklyHours(
  db: Db,
  input: CoachHoursInput,
): Promise<Result<{ windows: number }, DomainError>> {
  const checked = checkWeeklyHours(input.windows);
  if (!checked.ok) {
    return checked;
  }
  return inTransaction(db, async (tx) => {
    if ((await lockCoach(tx, input.coachId, input.clubId)) === undefined) {
      return err(new DomainError("not_found", "coach.not_found"));
    }
    await tx.serviceCoachHours.deleteMany({ where: { coachId: input.coachId } });
    await tx.serviceCoachHours.createMany({
      data: checked.value.map((window) => ({ ...window, coachId: input.coachId })),
    });
    await writeAudit(tx, {
      clubId: input.clubId,
      entityType: "club",
      entityId: input.clubId,
      action: "service_coach_hours_set",
      fromState: null,
      toState: null,
      actor: input.actor,
      data: { coachId: input.coachId, windows: checked.value.length },
      at: input.now,
    });
    return ok({ windows: checked.value.length });
  });
}

export interface CoachExceptionInput {
  readonly clubId: string;
  readonly coachId: string;
  readonly exception: CoachException;
  readonly actor: StaffAuditActor;
  readonly now: Date;
}

/** يضيف استثناء يوم. المكرر بالنافذة نفسها لا يُكتب مرتين (فهرس فريد). */
export async function addCoachException(
  db: Db,
  input: CoachExceptionInput,
): Promise<Result<{ added: boolean }, DomainError>> {
  const checked = checkCoachException(input.exception);
  if (!checked.ok) {
    return checked;
  }
  const { date, kind, window } = checked.value;
  return inTransaction(db, async (tx) => {
    if ((await lockCoach(tx, input.coachId, input.clubId)) === undefined) {
      return err(new DomainError("not_found", "coach.not_found"));
    }
    const added = await tx.$executeRaw`
      INSERT INTO service_coach_exceptions (id, coach_id, on_date, kind, start_minute, end_minute)
      VALUES (gen_random_uuid(), ${input.coachId}::uuid, ${date}::date, ${kind},
        ${window?.startMinute ?? null}::smallint, ${window?.endMinute ?? null}::smallint)
      ON CONFLICT DO NOTHING`;
    return ok({ added: added === 1 });
  });
}

/** توفر المدرب كما يقرؤه قرار إنشاء الموعد. */
export async function loadCoachAvailability(tx: Tx, coachId: string): Promise<CoachAvailability> {
  const [hours, exceptions] = [
    await tx.serviceCoachHours.findMany({ where: { coachId } }),
    await tx.serviceCoachException.findMany({ where: { coachId } }),
  ];
  return {
    hours,
    exceptions: exceptions.map((row): CoachException => {
      const date = row.onDate.toISOString().slice(0, DATE_LENGTH);
      const window =
        row.startMinute === null || row.endMinute === null
          ? null
          : { startMinute: row.startMinute, endMinute: row.endMinute };
      if (row.kind === "unavailable") {
        return { date, kind: "unavailable", window };
      }
      if (window === null) {
        throw new DomainError("invariant", "coach_exception.window_missing");
      }
      return { date, kind: "available", window };
    }),
  };
}
