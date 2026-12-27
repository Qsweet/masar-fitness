/**
 * إدخال المدربين بساعاتهم ومواعيدهم التلقائية بأمر واحد (القرار 189)، على نهج `pt:import` (القرار 187): بلا `apply`
 * خطة بلا كتابة، ومعه معاملة واحدة بدوال شاشة المدرب نفسها ثم سطر تدقيق يختم كل مدرب. المختوم لا يُمس ثانية ولو
 * غيّر المالك اسمه أو ساعاته أو أوقفه، ومدرب أنشأه بيده بالاسم نفسه يوقف سطره وحده.
 */
import { createHash } from "node:crypto";
import {
  DomainError,
  clubMoment,
  err,
  ok,
  parseZonedDateTime,
  plannedAutoSlots,
  SERVICE_TIME_ZONE,
  type HoursSetting,
  type Result,
  type VenueRules,
} from "@masar/domain";
import { resolveImportClub, resolveImportStaff } from "../catalog-admin/import-target";
import { lockClubCatalogStatus } from "../catalog-admin/locks";
import type { Db } from "../client";
import { writeAudit, type StaffAuditActor } from "../commerce/audit";
import { abort, inTransaction, type Tx } from "../commerce/transaction";
import { setCoachAutoSlots } from "./auto-slot-setting";
import { syncCoachSlots } from "./auto-slots";
import { loadClubHours } from "./club-hours";
import { setCoachWeeklyHours } from "./coach-hours";
import {
  IMPORT_SEATS,
  IMPORT_SESSION_MINUTES,
  type CoachImportArgs,
  type CoachLine,
} from "./coach-import-args";
import { saveServiceCoach } from "./coaches";
import { loadVenueRules } from "./settings";

export const COACH_IMPORT_ACTION = "service_coach_imported";

export interface CoachImportRun {
  readonly apply: boolean;
  /** `SERVICES_ENABLED` و`CHECKOUT_ENABLED` مفتوحان: بدونهما لا شاشة في اللوحة تعدّل ما يُنشأ. */
  readonly servicesEnabled: boolean;
  readonly clubSlug?: string | undefined;
  readonly staffEmail?: string | undefined;
  readonly args: CoachImportArgs;
  readonly now: Date;
}

export interface PlannedCoach {
  readonly action: "create" | "done" | "blocked";
  readonly line: CoachLine;
  /** مواعيد أسبوع كامل من الغد، بعد ساعات النادي والخدمة وإغلاقاته. */
  readonly weekly: number;
}

export interface CoachImportReport {
  readonly applied: boolean;
  readonly clubSlug: string;
  readonly coaches: readonly PlannedCoach[];
  /** مواعيد أُنشئت الآن؛ صفر في الخطة. */
  readonly slots: number;
}

interface Context {
  readonly clubId: string;
  readonly args: CoachImportArgs;
  readonly facilityHours: HoursSetting;
  readonly venue: VenueRules;
  readonly now: Date;
}

/** ختم السطر: التدقيق لا يحمل اسمًا، والمالك قد يغيّر الاسم في اللوحة. */
function sealOf({ name }: CoachLine): string {
  return createHash("sha256").update(name.ar).digest("hex");
}

async function schemaReady(db: Db): Promise<boolean> {
  const rows = await db.$queryRaw<{ found: number }[]>`
    SELECT count(*)::int AS found FROM information_schema.columns
    WHERE table_schema = current_schema() AND (table_name, column_name) IN
      (('service_coaches', 'auto_slots'), ('service_slots', 'closed_auto'))`;
  return rows[0]?.found === 2;
}

const DAYS_PER_WEEK = 7;
const MS_PER_DAY = 86_400_000;

/** سبعة أيام كاملة من منتصف ليل الغد: الجدول أسبوعي، فالعدد لا يتغير بساعة تشغيل الأمر. */
function weeklyCount(line: CoachLine, { args, venue, now }: Context): number {
  const tomorrow = clubMoment(new Date(now.getTime() + MS_PER_DAY)).date;
  const start = parseZonedDateTime(`${tomorrow}T00:00`, SERVICE_TIME_ZONE);
  if (!start.ok) {
    throw start.error;
  }
  const from = start.value.getTime();
  const rules = {
    category: args.category,
    minutes: IMPORT_SESSION_MINUTES,
    capacity: IMPORT_SEATS,
    coachActive: true,
    venue,
    availability: { hours: line.windows, exceptions: [] },
  };
  return plannedAutoSlots(rules, new Date(from - 1), DAYS_PER_WEEK + 1).filter(
    (slot) => slot.startsAt.getTime() < from + DAYS_PER_WEEK * MS_PER_DAY,
  ).length;
}

async function planCoaches(db: Db | Tx, context: Context): Promise<PlannedCoach[]> {
  const { clubId, args } = context;
  const sealed = await db.auditLog.findMany({
    where: { clubId, entityType: "club", action: COACH_IMPORT_ACTION },
    select: { data: true },
  });
  const seals = new Set(sealed.map((row) => (row.data as { line?: unknown } | null)?.line));
  const known = await db.serviceCoach.findMany({
    where: { clubId },
    select: { nameAr: true, nameEn: true },
  });
  const isKnown = ({ name }: CoachLine): boolean =>
    known.some(
      (coach) => coach.nameAr === name.ar || coach.nameEn.toLowerCase() === name.en.toLowerCase(),
    );
  return args.coaches.map((line) => ({
    action: seals.has(sealOf(line)) ? "done" : isKnown(line) ? "blocked" : "create",
    line,
    weekly: weeklyCount(line, context),
  }));
}

function must<T>(result: Result<T, DomainError>): T {
  return result.ok ? result.value : abort(result.error);
}

async function createCoach(
  tx: Tx,
  { clubId, args, now }: Context,
  line: CoachLine,
  actor: StaffAuditActor,
): Promise<string> {
  const common = { clubId, actor, now };
  const { name, windows } = line;
  const { coachId } = must(
    await saveServiceCoach(tx, { ...common, name, category: args.category, active: true }),
  );
  must(await setCoachWeeklyHours(tx, { ...common, coachId, windows }));
  const setting = { enabled: true, minutes: IMPORT_SESSION_MINUTES, capacity: IMPORT_SEATS };
  must(await setCoachAutoSlots(tx, { ...common, coachId, setting }));
  await writeAudit(tx, {
    clubId,
    entityType: "club",
    entityId: clubId,
    action: COACH_IMPORT_ACTION,
    fromState: null,
    toState: null,
    actor,
    data: { coachId, line: sealOf(line) },
    at: now,
  });
  return coachId;
}

function applyPlan(db: Db, context: Context, actor: StaffAuditActor) {
  return inTransaction<{ coaches: PlannedCoach[]; created: string[] }>(db, async (tx) => {
    // تشغيلان معًا يتسلسلان، والثاني يجد الأسطر مختومة
    await lockClubCatalogStatus(tx, context.clubId);
    const coaches = await planCoaches(tx, context);
    const created: string[] = [];
    for (const planned of coaches) {
      if (planned.action === "create") {
        created.push(await createCoach(tx, context, planned.line, actor));
      }
    }
    return ok({ coaches, created });
  });
}

async function loadContext(
  db: Db,
  run: CoachImportRun,
): Promise<Result<Context & { readonly clubSlug: string }, DomainError>> {
  if (!(await schemaReady(db))) {
    return err(new DomainError("conflict", "coach_import.schema_not_ready"));
  }
  if (run.apply && !run.servicesEnabled) {
    return err(new DomainError("conflict", "coach_import.services_closed"));
  }
  const club = await resolveImportClub(db, run.clubSlug);
  if (!club.ok) {
    return club;
  }
  const facilityHours = await loadClubHours(db);
  if (facilityHours === null) {
    return err(new DomainError("conflict", "coach_import.hours_unreadable"));
  }
  const { id: clubId, slug: clubSlug } = club.value;
  const venue = await loadVenueRules(db, clubId, facilityHours);
  return ok({ clubId, clubSlug, args: run.args, facilityHours, venue, now: run.now });
}

/** المواعيد بعد اعتماد المدربين: كل مدرب معاملته، وما تعثّر يكمله العامل المجدول. */
export async function runCoachImport(
  db: Db,
  run: CoachImportRun,
): Promise<Result<CoachImportReport, DomainError>> {
  const loaded = await loadContext(db, run);
  if (!loaded.ok) {
    return loaded;
  }
  const { clubSlug, ...context } = loaded.value;
  if (!run.apply) {
    return ok({ applied: false, clubSlug, coaches: await planCoaches(db, context), slots: 0 });
  }
  const staff = await resolveImportStaff(db, context.clubId, run.staffEmail);
  if (!staff.ok) {
    return staff;
  }
  const actor: StaffAuditActor = `staff:${staff.value}`;
  const applied = await applyPlan(db, context, actor);
  if (!applied.ok) {
    return applied;
  }
  let slots = 0;
  for (const coachId of applied.value.created) {
    const { clubId, facilityHours, now } = context;
    const synced = await syncCoachSlots(db, { clubId, coachId, facilityHours, actor, now });
    slots += synced.ok ? synced.value.created : 0;
  }
  return ok({ applied: true, clubSlug, coaches: applied.value.coaches, slots });
}
