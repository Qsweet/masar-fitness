/**
 * المواعيد (القراران 173 و178): مدرب ووقت وطاقة. الموعد يُنشأ داخل توفر المدرب ونافذة حصص فئته وساعات
 * المرفق المنشورة، ولا يتداخل موعدان مفتوحان لمدرب (محفّز تحت قفل صفه)، ووقته لا يُعدَّل. إلغاؤه في
 * `slot-cancel.ts` وتبديل مدربه في `slot-coach.ts`.
 */
import {
  DomainError,
  decideSlot,
  err,
  isWithinVenueHours,
  ok,
  type HoursSetting,
  type Result,
  type ServiceCategory,
} from "@masar/domain";
import type { Db } from "../client";
import { writeAudit, type StaffAuditActor } from "../commerce/audit";
import { inTransaction, type Tx } from "../commerce/transaction";
import { clearUpcomingAuto } from "./auto-slot-rows";
import { loadCoachAvailability } from "./coach-hours";
import { lockCoach } from "./coaches";
import { categoryOf } from "./entitlement-read";
import { loadVenueRules } from "./settings";
import { mapServiceDbError } from "./sql-errors";

export interface CreateSlotInput {
  readonly clubId: string;
  readonly coachId: string;
  readonly startsAt: Date;
  readonly endsAt: Date;
  /** يحددها المشغّل لكل موعد، حتى سقف النظام 35. لا قيمة افتراضية. */
  readonly capacity: number;
  /** إعداد `club.hours` المنشور. */
  readonly facilityHours: HoursSetting;
  readonly actor: StaffAuditActor;
  readonly now: Date;
}

/** ينشئ موعدًا داخل معاملة قائمة. كل رفض يسبق الكتابة. */
export async function createSlotInTransaction(
  tx: Tx,
  input: CreateSlotInput,
): Promise<Result<{ slotId: string }, DomainError>> {
  const coach = await lockCoach(tx, input.coachId, input.clubId);
  if (coach === undefined) {
    return err(new DomainError("not_found", "coach.not_found"));
  }
  const decision = decideSlot(
    {
      startsAt: input.startsAt,
      endsAt: input.endsAt,
      capacity: input.capacity,
      category: categoryOf(coach.category),
      venue: await loadVenueRules(tx, input.clubId, input.facilityHours),
      coachActive: coach.active,
      availability: await loadCoachAvailability(tx, coach.id),
    },
    input.now,
  );
  if (!decision.ok) {
    return decision;
  }
  // ما يدخله الموظف بيده يغلب التلقائي الخالي؛ والمحجوز يبقى فيرفض المحفّز التداخل
  await clearUpcomingAuto(tx, coach.id, input.now, input);
  const slot = await tx.serviceSlot.create({
    data: {
      clubId: input.clubId,
      coachId: coach.id,
      category: coach.category,
      startsAt: input.startsAt,
      endsAt: input.endsAt,
      capacity: input.capacity,
      createdAt: input.now,
      updatedAt: input.now,
    },
    select: { id: true },
  });
  await writeAudit(tx, {
    clubId: input.clubId,
    entityType: "club",
    entityId: input.clubId,
    action: "service_slot_created",
    fromState: null,
    toState: "open",
    actor: input.actor,
    data: { slotId: slot.id, coachId: coach.id, capacity: input.capacity },
    at: input.now,
  });
  return ok({ slotId: slot.id });
}

/** ينشئ موعدًا مفتوحًا لمدرب مفعّل داخل توفره. تداخل مواعيده ⇒ `slot.coach_overlap`. */
export async function createServiceSlot(
  db: Db,
  input: CreateSlotInput,
): Promise<Result<{ slotId: string }, DomainError>> {
  try {
    return await inTransaction(db, (tx) => createSlotInTransaction(tx, input));
  } catch (error) {
    const mapped = mapServiceDbError(error);
    if (mapped !== undefined) {
      return err(mapped);
    }
    throw error;
  }
}

export interface BookableSlot {
  readonly id: string;
  readonly category: ServiceCategory;
  readonly startsAt: Date;
  readonly endsAt: Date;
  readonly seatsLeft: number;
  /** الملف العام وحده: المعرّف والاسم. */
  readonly coach: { readonly id: string; readonly nameAr: string; readonly nameEn: string };
}

export interface BookableSlotsQuery {
  readonly clubId: string;
  readonly category: ServiceCategory;
  /** نافذة العرض `[from, until)`؛ ما بدأ قبل `from` لا يُعرض. */
  readonly from: Date;
  readonly until: Date;
  /** إعداد `club.hours` المنشور: موعد صار خارج ساعات المرفق لا يُعرض. */
  readonly facilityHours: HoursSetting;
}

const MAX_BOOKABLE_SLOTS = 200;

/** المواعيد المفتوحة القادمة التي فيها مقعد، لمدربين مفعّلين، داخل ساعات الفئة والمرفق، بترتيب الوقت. */
export async function listBookableSlots(
  db: Db,
  query: BookableSlotsQuery,
): Promise<readonly BookableSlot[]> {
  const rows = await db.serviceSlot.findMany({
    where: {
      bookedCount: { lt: db.serviceSlot.fields.capacity },
      fullCapacity: null,
      clubId: query.clubId,
      category: query.category,
      status: "open",
      startsAt: { gte: query.from, lt: query.until },
      coach: { active: true },
    },
    orderBy: [{ startsAt: "asc" }, { id: "asc" }],
    take: MAX_BOOKABLE_SLOTS,
    select: {
      id: true,
      category: true,
      startsAt: true,
      endsAt: true,
      capacity: true,
      bookedCount: true,
      coach: { select: { id: true, nameAr: true, nameEn: true } },
    },
  });
  const venue = await loadVenueRules(db, query.clubId, query.facilityHours);
  return rows
    .filter((row) => isWithinVenueHours({ ...row, category: query.category }, venue))
    .map((row) => ({
      id: row.id,
      category: query.category,
      startsAt: row.startsAt,
      endsAt: row.endsAt,
      seatsLeft: row.capacity - row.bookedCount,
      coach: row.coach,
    }));
}
