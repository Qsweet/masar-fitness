/**
 * المواعيد التلقائية من ساعات المدرب (القرار 189). دالة واحدة تطابق القائم بالمطلوب: تعمل بعد حفظ الساعات أو
 * الإعداد، وكل خمس دقائق من عامل البريد. تُحسب الخطة بلا قفل أولًا، فالدورة التي لا عمل فيها قراءة فقط؛ وإن وُجد
 * فرق أُعيد حسابه تحت قفل المدرب ثم كُتب، فتشغيلان معًا نتيجتهما نتيجة واحد.
 */
import {
  DomainError,
  diffAutoSlots,
  err,
  isInsideHours,
  isWithinAvailability,
  isWithinVenueHours,
  ok,
  plannedAutoSlots,
  type AutoSlotDiff,
  type HoursSetting,
  type Result,
} from "@masar/domain";
import type { Db } from "../client";
import { writeAudit, type StaffAuditActor } from "../commerce/audit";
import { inTransaction, type Tx } from "../commerce/transaction";
import { closeBookedAuto, removeUnbookedAuto, reopenBookedAuto } from "./auto-slot-rows";
import { loadCoachAvailability } from "./coach-hours";
import { lockCoach } from "./coaches";
import { categoryOf } from "./entitlement-read";
import { loadVenueRules } from "./settings";

export interface SyncCoachInput {
  readonly clubId: string;
  readonly coachId: string;
  /** إعداد `club.hours` المنشور. */
  readonly facilityHours: HoursSetting;
  readonly actor: StaffAuditActor | "system";
  readonly now: Date;
}

export interface SyncedSlots {
  readonly created: number;
  readonly removed: number;
  /** مواعيد محجوزة أُغلقت مقاعدها الشاغرة أو عادت. */
  readonly resized: number;
}

const NOTHING: SyncedSlots = { created: 0, removed: 0, resized: 0 };

type CoachRow = NonNullable<Awaited<ReturnType<Tx["serviceCoach"]["findFirst"]>>>;

/** مواعيده التي لم تنتهِ، والأوقات التي لا يُعاد فيها موعد: ما ألغاه موظف وما نُقل إلى غيره. */
async function loadStanding(db: Db | Tx, coachId: string, now: Date) {
  const rows = await db.serviceSlot.findMany({
    where: { coachId, endsAt: { gt: now } },
    select: {
      id: true,
      startsAt: true,
      endsAt: true,
      capacity: true,
      bookedCount: true,
      status: true,
      auto: true,
      closedAuto: true,
      fullCapacity: true,
    },
  });
  const skipped = await db.serviceSlotSkip.findMany({ where: { coachId, endsAt: { gt: now } } });
  return {
    standing: rows
      .filter((row) => row.status === "open")
      // ما بدأ وقته يبقى كما هو
      .map((row) => ({ ...row, auto: row.auto && row.startsAt > now })),
    skips: [...rows.filter((row) => row.status !== "open" && !row.closedAuto), ...skipped],
  };
}

async function planSync(
  db: Db | Tx,
  coach: CoachRow,
  { facilityHours, now }: Pick<SyncCoachInput, "facilityHours" | "now">,
): Promise<AutoSlotDiff> {
  const capacity = coach.autoSlotCapacity;
  const standing = await loadStanding(db, coach.id, now);
  if (!coach.autoSlots || !coach.active) {
    return diffAutoSlots({ planned: [], capacity, ...standing, isInside: () => false });
  }
  const rules = {
    category: categoryOf(coach.category),
    minutes: coach.autoSlotMinutes,
    capacity,
    coachActive: coach.active,
    venue: await loadVenueRules(db, coach.clubId, facilityHours),
    availability: await loadCoachAvailability(db, coach.id),
  };
  return diffAutoSlots({
    planned: plannedAutoSlots(rules, now),
    capacity,
    ...standing,
    isInside: (slot) => isInsideHours(rules, slot, now),
  });
}

const isEmpty = (diff: AutoSlotDiff): boolean =>
  [diff.create, diff.remove, diff.close, diff.reopen].every((list) => list.length === 0);

/** الكتابة تحت قفل المدرب. سطر تدقيق واحد بالأعداد، لا سطر لكل موعد. */
async function applySync(
  tx: Tx,
  coach: CoachRow,
  diff: AutoSlotDiff,
  { actor, facilityHours, now }: SyncCoachInput,
): Promise<SyncedSlots> {
  const removed = await removeUnbookedAuto(tx, diff.remove, now);
  // حجز سبق قفل الموعد أبقاه مكانه، فيُعاد حساب ما يُنشأ حوله وما تُغلق مقاعده
  const { create, close, reopen } =
    removed === diff.remove.length ? diff : await planSync(tx, coach, { facilityHours, now });
  const closed = await closeBookedAuto(tx, close, now);
  const resized = closed + (await reopenBookedAuto(tx, reopen, now));
  await tx.serviceSlot.createMany({
    data: create.map(({ startsAt, endsAt }) => ({
      clubId: coach.clubId,
      coachId: coach.id,
      category: coach.category,
      startsAt,
      endsAt,
      capacity: coach.autoSlotCapacity,
      auto: true,
      createdAt: now,
      updatedAt: now,
    })),
  });
  const synced = { created: create.length, removed, resized };
  await writeAudit(tx, {
    clubId: coach.clubId,
    entityType: "club",
    entityId: coach.clubId,
    action: "service_auto_slots_set",
    fromState: null,
    toState: null,
    actor,
    data: { coachId: coach.id, ...synced },
    at: now,
  });
  return synced;
}

/**
 * يجعل مواعيد المدرب التلقائية كما تقول ساعاته الآن. لا يمس حجزًا ولا موعدًا يدويًا، ولا يعيد ما ألغاه موظف. موعد
 * محجوز خرج من الساعات تُغلق مقاعده الشاغرة، وتعود إن عادت الساعات. إعادته بلا أثر.
 */
export async function syncCoachSlots(
  db: Db,
  input: SyncCoachInput,
): Promise<Result<SyncedSlots, DomainError>> {
  const where = { id: input.coachId, clubId: input.clubId };
  const coach = await db.serviceCoach.findFirst({ where });
  if (coach === null) {
    return err(new DomainError("not_found", "coach.not_found"));
  }
  if (isEmpty(await planSync(db, coach, input))) {
    return ok(NOTHING);
  }
  return inTransaction(db, async (tx) => {
    await lockCoach(tx, input.coachId, input.clubId);
    const locked = await tx.serviceCoach.findUniqueOrThrow({ where: { id: input.coachId } });
    const diff = await planSync(tx, locked, input);
    return ok(isEmpty(diff) ? NOTHING : await applySync(tx, locked, diff, input));
  });
}

export interface AutoScheduleRun extends SyncedSlots {
  readonly coaches: number;
  readonly failures: readonly { readonly coachId: string; readonly error: unknown }[];
}

/** كل مدرب مواعيده تلقائية، ومن بقي له بعد إيقافها موعد تلقائي خالٍ أو بمقاعد لم تُغلق. عطل مدرب لا يوقف غيره. */
export async function syncAutoSlots(
  db: Db,
  input: Pick<SyncCoachInput, "facilityHours" | "now">,
): Promise<AutoScheduleRun> {
  const leftover = {
    auto: true,
    status: "open",
    startsAt: { gt: input.now },
    OR: [{ bookedCount: 0 }, { fullCapacity: null }],
  };
  const coaches = await db.serviceCoach.findMany({
    where: { OR: [{ autoSlots: true }, { slots: { some: leftover } }] },
    orderBy: { id: "asc" },
    select: { id: true, clubId: true },
  });
  const failures: { coachId: string; error: unknown }[] = [];
  let total = NOTHING;
  for (const { id: coachId, clubId } of coaches) {
    try {
      const synced = await syncCoachSlots(db, { ...input, clubId, coachId, actor: "system" });
      if (!synced.ok) {
        throw synced.error;
      }
      const { created, removed, resized } = synced.value;
      total = {
        created: total.created + created,
        removed: total.removed + removed,
        resized: total.resized + resized,
      };
    } catch (error) {
      failures.push({ coachId, error });
    }
  }
  return { coaches: coaches.length, ...total, failures };
}

export interface BookedOutside {
  readonly id: string;
  readonly startsAt: Date;
}

export interface CoachSchedule {
  /** مواعيد تلقائية قادمة مفتوحة، محجوزة وخالية. */
  readonly upcomingAuto: number;
  /** مواعيد قادمة محجوزة لم تعد داخل ساعاته أو ساعات الخدمة: لا تتغير وحدها، ويحسمها المالك. */
  readonly bookedOutside: readonly BookedOutside[];
}

/** ما يراه المالك في صفحة المدرب عن مواعيده القادمة. */
export async function getCoachSchedule(
  db: Db,
  input: Omit<SyncCoachInput, "actor">,
): Promise<CoachSchedule> {
  const { clubId, coachId, now } = input;
  const upcoming = { clubId, coachId, status: "open", startsAt: { gt: now } };
  const upcomingAuto = await db.serviceSlot.count({ where: { ...upcoming, auto: true } });
  const booked = await db.serviceSlot.findMany({
    where: { ...upcoming, bookedCount: { gt: 0 } },
    orderBy: { startsAt: "asc" },
    select: { id: true, startsAt: true, endsAt: true, category: true },
  });
  if (booked.length === 0) {
    return { upcomingAuto, bookedOutside: [] };
  }
  const venue = await loadVenueRules(db, clubId, input.facilityHours);
  const availability = await loadCoachAvailability(db, coachId);
  const outside = booked.filter(
    (row) =>
      !isWithinVenueHours({ ...row, category: categoryOf(row.category) }, venue) ||
      !isWithinAvailability(row, availability),
  );
  return { upcomingAuto, bookedOutside: outside.map(({ id, startsAt }) => ({ id, startsAt })) };
}
